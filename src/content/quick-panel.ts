import type { ClientStatus, StatusConfig } from '../shared/types';
import { STATUS_CONFIG, GROUP_LABELS } from '../shared/statuses';
import { PANEL_HIDE_DELAY } from '../shared/constants';
import { getIcon, getStatusIconBox } from '../shared/icons';

// ====QUICK PANEL=============================================

export class QuickPanel {
    private element: HTMLElement | null = null;
    private currentLeadId: string | null = null;
    private currentClientName: string | null = null;
    private currentStatus: ClientStatus | null = null;
    private coldGroupOpen = false;
    private hideTimeout: ReturnType<typeof setTimeout> | null = null;
    private theme: 'light' | 'dark' = 'light';
    private statusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG;

    private allowedStatuses: string[] = [];

    private currentAnchor: HTMLElement | null = null;

    constructor(
        private onStatusSelect: (leadId: string | null, clientName: string, status: ClientStatus) => void
    ) {}

    setStatusConfig(config: Record<ClientStatus, StatusConfig>): void {
        this.statusConfig = config;
    }

    setTheme(theme: 'light' | 'dark'): void {
        this.theme = theme;
        if (this.element) {
            this.element.dataset.theme = theme;
        }
    }

    show(
        anchor: HTMLElement,
        leadId: string | null,
        clientName: string,
        currentStatus: ClientStatus,
        allowedStatuses: string[]
    ): void {
        this.hide();
        this.allowedStatuses = allowedStatuses;

        this.currentAnchor = anchor;
        this.currentLeadId = leadId;
        this.currentClientName = clientName;
        this.currentStatus = currentStatus;
        this.coldGroupOpen = false;

        this.element = this.render();
        this.element.style.position = 'absolute';
        this.element.style.visibility = 'hidden';

        document.body.appendChild(this.element);

        this.adjustPosition(anchor);
        this.element.style.visibility = 'visible';
    }

    hide(): void {
        if (this.hideTimeout) {
            clearTimeout(this.hideTimeout);
            this.hideTimeout = null;
        }
        this.element?.remove();
        this.element = null;
        this.currentAnchor = null;
        this.currentLeadId = null;
        this.currentClientName = null;
        this.currentStatus = null;
    }

    private adjustPosition(anchor: HTMLElement): void {
        if (!this.element) return;
        this.currentAnchor = anchor;

        const rect = anchor.getBoundingClientRect();
        const panelRect = this.element.getBoundingClientRect();
        const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
        const scrollY = window.pageYOffset || document.documentElement.scrollTop;
        const margin = 10;

        let left = rect.right + scrollX + margin;
        if (rect.right + panelRect.width + margin > window.innerWidth) {
            left = rect.left + scrollX - panelRect.width - margin;
        }
        left = Math.max(scrollX + 8, Math.min(left, scrollX + window.innerWidth - panelRect.width - 8));

        let top = rect.top + scrollY;
        if (rect.top + panelRect.height + margin > window.innerHeight) {
            top = scrollY + window.innerHeight - panelRect.height - margin;
        }
        top = Math.max(scrollY + 8, top);

        this.element.style.left = `${left}px`;
        this.element.style.top = `${top}px`;
    }

    hideWithDelay(): void {
        if (this.hideTimeout) clearTimeout(this.hideTimeout);
        this.hideTimeout = setTimeout(() => {
            if (!this.element?.matches(':hover')) {
                this.hide();
            }
        }, PANEL_HIDE_DELAY);
    }

    // ====RENDER===============================================

    private render(): HTMLElement {
        const panel = document.createElement('div');
        panel.className = 'quick-panel';
        panel.dataset.theme = this.theme;

        panel.addEventListener('mouseleave', () => {
            this.hide();
        });

        const filter = (statuses: ClientStatus[]) => statuses.filter((s) => this.allowedStatuses.includes(s));

        const activeRow = filter(['new', 'hot', 'warm']);
        const currentRow = filter(['active', 'renewal']);
        const archiveRow = filter(['dead', 'not_target', 'unclear']);

        if (activeRow.length > 0) panel.appendChild(this.renderRow(activeRow));
        if (currentRow.length > 0) panel.appendChild(this.renderRow(currentRow));

        const coldGroup = this.renderColdGroup();
        if (coldGroup) panel.appendChild(coldGroup);

        if (archiveRow.length > 0) panel.appendChild(this.renderRow(archiveRow));

        if (panel.children.length === 0) {
            const msg = document.createElement('div');
            msg.style.fontSize = '12px';
            msg.style.color = this.theme === 'dark' ? '#a0a4ab' : '#666';
            msg.style.padding = '8px';
            msg.textContent = 'Все статусы скрыты в вашем профиле.';
            panel.appendChild(msg);
        }

        return panel;
    }

    private renderRow(statuses: ClientStatus[]): HTMLElement {
        const row = document.createElement('div');
        row.className = 'quick-panel__row';
        statuses.forEach((status) => {
            row.appendChild(this.renderButton(status));
        });
        return row;
    }

    private renderButton(status: ClientStatus): HTMLElement {
        const config = this.statusConfig[status];
        const button = document.createElement('button');
        button.className = 'quick-panel__button';

        button.style.borderColor = config.color;
        button.style.display = 'inline-flex';
        button.style.alignItems = 'center';
        button.style.gap = '4px';
        button.innerHTML = `${getStatusIconBox(config, 15, 10)} <span>${config.fullLabel}</span>`;

        if (status === this.currentStatus) {
            button.classList.add('quick-panel__button--current');
        }

        button.addEventListener('click', () => {
            if (this.currentClientName) {
                this.onStatusSelect(this.currentLeadId, this.currentClientName, status);
                this.hide();
            }
        });

        return button;
    }

    private renderColdGroup(): HTMLElement | null {
        const allColdStatuses: ClientStatus[] = [
            'cold_competitor_software',
            'cold_competitor_dealer',
            'cold_refusal_demo',
            'cold_refusal_start',
            'passive'
        ];

        const coldStatuses = allColdStatuses.filter((s) => this.allowedStatuses.includes(s));

        if (coldStatuses.length === 0) return null;

        const firstColdConfig = this.statusConfig[coldStatuses[0]];

        const group = document.createElement('div');
        group.className = 'quick-panel__group';

        const header = document.createElement('button');
        header.className = 'quick-panel__group-header';

        header.style.border = '2px solid';
        header.style.borderColor = firstColdConfig.color;
        header.style.display = 'flex';
        header.style.alignItems = 'center';
        header.style.justifyContent = 'space-between';
        header.style.gap = '4px';

        const updateHeader = () => {
            const arrowIcon = getIcon(this.coldGroupOpen ? 'chevronDown' : 'chevronRight', 13);
            header.innerHTML = `
                <span style="display:inline-flex;align-items:center;gap:4px;">
                    ${getStatusIconBox(firstColdConfig, 15, 10)}
                    <span>${GROUP_LABELS.cold} (${coldStatuses.length})</span>
                </span>
                ${arrowIcon}
            `;
        };
        updateHeader();

        const items = document.createElement('div');
        items.className = 'quick-panel__group-items';

        coldStatuses.forEach((status) => {
            const config = this.statusConfig[status];
            const button = document.createElement('button');
            button.className = 'quick-panel__button';

            button.style.borderColor = config.color;
            button.style.display = 'flex';
            button.style.alignItems = 'center';
            button.style.gap = '4px';
            button.style.textAlign = 'left';
            button.style.width = '100%';

            button.innerHTML = `${getStatusIconBox(config, 15, 10)} <span>${config.label}</span>`;

            if (status === this.currentStatus) {
                button.classList.add('quick-panel__button--current');
            }

            button.addEventListener('click', () => {
                if (this.currentClientName) {
                    this.onStatusSelect(this.currentLeadId, this.currentClientName, status);
                    this.hide();
                }
            });

            items.appendChild(button);
        });

        header.addEventListener('click', (e) => {
            e.stopPropagation();
            this.coldGroupOpen = !this.coldGroupOpen;
            items.style.display = this.coldGroupOpen ? 'flex' : 'none';
            updateHeader();
            if (this.currentAnchor) {
                this.adjustPosition(this.currentAnchor);
            }
        });

        items.style.display = this.coldGroupOpen ? 'flex' : 'none';

        group.appendChild(header);
        group.appendChild(items);

        return group;
    }
}
