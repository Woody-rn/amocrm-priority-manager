import type { Client, ClientStatus, KodeksRegistryMap, StatusConfig } from '../shared/types';
import type { ColleagueDealInfo } from '../shared/amo-api.service';
import { KODEKS_CONFIG } from '../shared/constants';
import { STATUS_CONFIG } from '../shared/statuses';
import { getIcon } from '../shared/icons';
import { getAccessibleTextColor, hexToRgba } from '../shared/utils/color-math';
import type { PageType } from '../shared/constants';

// ====HIGHLIGHTER=============================================

export class Highlighter {
    private readonly BASE_CLASS = 'priority-client';
    private readonly BADGE_CLASS = 'priority-badge';
    private readonly BADGE_FIXED_CLASS = 'priority-badge-fixed';
    private readonly COUNT_BADGE_CLASS = 'priority-deal-count';
    private readonly BADGES_WRAPPER_CLASS = 'priority-badges-wrapper';

    private statusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG;
    private highlightOpacity = 0.15;
    private kodeksRegistry: KodeksRegistryMap = {};

    private pageType: PageType | null = null;
    private showKodeksInTodo = true;
    private statusesEnabled = true;

    private activePopover: HTMLElement | null = null;
    private popoverHideTimer: ReturnType<typeof setTimeout> | null = null;
    private popoverOutsideBound = false;

    setPageType(pageType: PageType | null): void {
        this.pageType = pageType;
    }

    setShowKodeksInTodo(show: boolean): void {
        this.showKodeksInTodo = show;
    }

    setStatusesEnabled(enabled: boolean): void {
        this.statusesEnabled = enabled;
    }

    setKodeksRegistry(registry: KodeksRegistryMap): void {
        this.kodeksRegistry = registry;
    }

    setStatusConfig(config: Record<ClientStatus, StatusConfig>): void {
        this.statusConfig = config;
    }

    setHighlightOpacity(opacity: number): void {
        this.highlightOpacity = Math.max(0, Math.min(0.4, opacity));
    }

    apply(
        element: HTMLElement,
        status: ClientStatus,
        client: Client | null,
        clientName: string,
        otherDeals: Client[] = [],
        leadId: string | null = null,
        colleagueDeals: ColleagueDealInfo[] = []
    ): void {
        this.clear(element);

        const isTextarea = element.tagName === 'TEXTAREA' || element.tagName === 'INPUT';

        // Режим «без статусов»: рисуем только маркеры Кодекса и поповер +N
        if (!this.statusesEnabled) {
            if (isTextarea) {
                this.addFixedOnlyCount(element, otherDeals, colleagueDeals);
            } else {
                this.appendInlineKodeksShield(element, client);
                if (otherDeals.length > 0 || colleagueDeals.length > 0) {
                    this.addInlineCountBadge(element, otherDeals, colleagueDeals);
                }
            }
            element.dataset.clientName = clientName;
            if (leadId) {
                element.dataset.leadId = leadId;
            }
            return;
        }

        const config = this.statusConfig[status];
        element.classList.add(this.BASE_CLASS, config.className);

        if (this.highlightOpacity > 0) {
            const alpha =
                status === 'unclear'
                    ? Math.min(0.6, this.highlightOpacity * 2.2)
                    : status === 'wild'
                        ? Math.min(0.6, this.highlightOpacity * 1.3)
                        : this.highlightOpacity;

            element.style.setProperty('background-color', hexToRgba(config.color, alpha), 'important');
            element.style.setProperty('border-radius', '8px', 'important');
        }

        if (isTextarea) {
            this.addFixedBadgeWithCount(element, status, client, otherDeals, colleagueDeals);
        } else {
            this.addInlineBadge(element, status, client);
            if (otherDeals.length > 0 || colleagueDeals.length > 0) {
                this.addInlineCountBadge(element, otherDeals, colleagueDeals);
            }
        }

        element.dataset.clientName = clientName;
        element.dataset.status = status;
        if (leadId) {
            element.dataset.leadId = leadId;
        }
    }

    clear(element: HTMLElement): void {
        element.classList.forEach((cls) => {
            if (cls.startsWith('priority-')) {
                element.classList.remove(cls);
            }
        });

        element.style.removeProperty('background-color');
        element.style.removeProperty('border-radius');

        this.removeBadges(element);

        delete element.dataset.clientName;
        delete element.dataset.status;
        delete element.dataset.leadId;
    }

    clearAll(): void {
        document.querySelectorAll(`.${this.BASE_CLASS}`).forEach((el) => {
            this.clear(el as HTMLElement);
        });

        document.querySelectorAll(`.${this.BADGE_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll(`.${this.BADGE_FIXED_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll(`.${this.COUNT_BADGE_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll(`.${this.BADGES_WRAPPER_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll('.priority-kodeks-shield').forEach((s) => s.remove());
        this.hideDealsPopover();
    }
    // ====BADGES===============================================

    private applyBadgeColors(badge: HTMLElement, status: ClientStatus): void {
        const config = this.statusConfig[status];
        const textColor = getAccessibleTextColor(config.color);
        const isDarkText = textColor === '#18181b';

        badge.style.setProperty('background-color', config.color, 'important');
        badge.style.setProperty('color', textColor, 'important');

        if (isDarkText) {
            badge.classList.add('priority-badge-light');
        }

        if (status === 'cold_competitor_dealer') {
            badge.style.setProperty(
                'border',
                isDarkText ? '1px dashed #18181b' : '1px dashed #ffffff',
                'important'
            );
        }
    }

    private addFixedOnlyCount(
        element: HTMLElement,
        otherDeals: Client[],
        colleagueDeals: ColleagueDealInfo[] = []
    ): void {
        const totalCount = otherDeals.length + colleagueDeals.length;
        if (totalCount === 0) return;

        const wrapper = document.createElement('span');
        wrapper.className = this.BADGES_WRAPPER_CLASS;

        const countBadge = document.createElement('span');
        countBadge.className = this.COUNT_BADGE_CLASS;
        countBadge.textContent = `+${totalCount}`;
        if (colleagueDeals.length > 0) {
            countBadge.style.setProperty('background-color', '#ede9fe', 'important');
            countBadge.style.setProperty('color', '#5b21b6', 'important');
            countBadge.style.setProperty('border', '1px solid #c4b5fd', 'important');
        }
        this.attachDealsPopover(countBadge, otherDeals, colleagueDeals);
        wrapper.appendChild(countBadge);

        element.insertAdjacentElement('afterend', wrapper);
    }

    private addFixedBadgeWithCount(
        element: HTMLElement,
        status: ClientStatus,
        client: Client | null,
        otherDeals: Client[],
        colleagueDeals: ColleagueDealInfo[] = []
    ): void {
        const config = this.statusConfig[status];
        const parent = element.parentElement;
        if (!parent) return;

        const wrapper = document.createElement('span');
        wrapper.className = this.BADGES_WRAPPER_CLASS;

        const statusBadge = document.createElement('span');
        statusBadge.className = this.BADGE_FIXED_CLASS;
        statusBadge.innerHTML = `${getIcon(config.icon, 12)} <span>${config.fullLabel}</span>`;
        this.applyBadgeColors(statusBadge, status);
        wrapper.appendChild(statusBadge);

        const totalCount = otherDeals.length + colleagueDeals.length;
        if (totalCount > 0) {
            const countBadge = document.createElement('span');
            countBadge.className = this.COUNT_BADGE_CLASS;
            countBadge.textContent = `+${totalCount}`;
            if (colleagueDeals.length > 0) {
                countBadge.style.setProperty('background-color', '#ede9fe', 'important');
                countBadge.style.setProperty('color', '#5b21b6', 'important');
                countBadge.style.setProperty('border', '1px solid #c4b5fd', 'important');
            }
            this.attachDealsPopover(countBadge, otherDeals, colleagueDeals);
            wrapper.appendChild(countBadge);
        }

        this.appendAiBadge(wrapper, status, client);

        element.insertAdjacentElement('afterend', wrapper);
    }

    private addInlineBadge(element: HTMLElement, status: ClientStatus, client: Client | null): void {
        const config = this.statusConfig[status];
        const badge = document.createElement('span');

        badge.className = this.BADGE_CLASS;
        badge.innerHTML = `${getIcon(config.icon, 12)} <span>${config.fullLabel}</span>`;
        this.applyBadgeColors(badge, status);

        element.appendChild(badge);
        this.appendInlineKodeksShield(element, client);
    }

    private appendInlineKodeksShield(element: HTMLElement, client: Client | null): void {
        const inn = client?.originalCompanyINN?.trim();
        if (!inn) return;

        const record = this.kodeksRegistry[inn];
        if (!record || record.state === 'not_found') return;

        const isTodo = this.pageType === 'todo';
        if (isTodo && !this.showKodeksInTodo) return;

        const shield = document.createElement('a');
        shield.href = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(inn)}`;
        shield.target = '_blank';
        shield.rel = 'noopener noreferrer';
        shield.addEventListener('click', (e) => e.stopPropagation());

        const leadingClass = isTodo ? ' priority-kodeks-shield--leading' : '';

        if (record.state === 'free') {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--free${leadingClass}`;
            shield.innerHTML = getIcon('checkCircle', 11);
        } else if (record.state === 'assigned_us') {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--us${leadingClass}`;
            shield.innerHTML = getIcon('check', 11);
        } else if (record.state === 'stop_list') {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--stop-list${leadingClass}`;
            shield.innerHTML = getIcon('statusPassive', 11);
        } else {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--other${leadingClass}`;
            shield.innerHTML = getIcon('warning', 11);
        }

        const tillPart = record.till ? ` (до ${record.till})` : '';
        const partnerPart = record.partnerName ? ` — ${record.partnerName}` : '';
        shield.title = `Кодекс (ТЭ): ${record.rawText}${partnerPart}${tillPart}\nКлик — открыть на портале`;

        if (isTodo) {
            element.insertAdjacentElement('beforebegin', shield);
        } else {
            element.appendChild(shield);
        }
    }

    private appendAiBadge(container: HTMLElement, currentStatus: ClientStatus, client: Client | null): void {
        if (!client || !client.aiRecommendedStatus) return;
        if (client.aiRecommendedStatus === currentStatus) return;

        const aiConfig = this.statusConfig[client.aiRecommendedStatus];

        const separator = document.createElement('span');
        separator.className = 'priority-badge-ai-separator';
        separator.textContent = '➔';
        container.appendChild(separator);

        const aiBadge = document.createElement('span');
        aiBadge.className = `${this.BADGE_CLASS} priority-badge-ai`;
        aiBadge.innerHTML = `${getIcon('ai', 12)} ${getIcon(aiConfig.icon, 12)} <span>${aiConfig.label}</span>`;
        aiBadge.title = client.description || 'Рекомендация ИИ';
        this.applyBadgeColors(aiBadge, client.aiRecommendedStatus);

        container.appendChild(aiBadge);
    }

    private addInlineCountBadge(
        element: HTMLElement,
        otherDeals: Client[],
        colleagueDeals: ColleagueDealInfo[] = []
    ): void {
        const badge = document.createElement('span');
        badge.className = this.COUNT_BADGE_CLASS;
        badge.textContent = `+${otherDeals.length + colleagueDeals.length}`;
        this.attachDealsPopover(badge, otherDeals, colleagueDeals);
        element.appendChild(badge);
    }
    private attachDealsPopover(
        badge: HTMLElement,
        deals: Client[],
        colleagueDeals: ColleagueDealInfo[] = []
    ): void {
        if (!this.popoverOutsideBound) {
            document.addEventListener('click', (e) => {
                const target = e.target as HTMLElement;
                if (!target.closest('.priority-deals-popover') && !target.closest(`.${this.COUNT_BADGE_CLASS}`)) {
                    this.hideDealsPopover();
                }
            });
            window.addEventListener('scroll', () => this.hideDealsPopover(), { passive: true, capture: true });
            this.popoverOutsideBound = true;
        }

        const open = (e: Event) => {
            e.stopPropagation();
            if (this.popoverHideTimer) {
                clearTimeout(this.popoverHideTimer);
                this.popoverHideTimer = null;
            }
            this.showDealsPopover(badge, deals, colleagueDeals);
        };

        const scheduleClose = () => {
            if (this.popoverHideTimer) clearTimeout(this.popoverHideTimer);
            this.popoverHideTimer = setTimeout(() => {
                this.hideDealsPopover();
            }, 220);
        };

        badge.addEventListener('mouseenter', open);
        badge.addEventListener('click', (e) => {
            e.preventDefault();
            open(e);
        });
        badge.addEventListener('mouseleave', scheduleClose);
    }

    private showDealsPopover(
        anchor: HTMLElement,
        deals: Client[],
        colleagueDeals: ColleagueDealInfo[] = []
    ): void {
        this.hideDealsPopover();

        const popover = document.createElement('div');
        popover.className = 'priority-deals-popover';

        if (deals.length > 0) {
            const header = document.createElement('div');
            header.className = 'priority-deals-popover__header';
            header.textContent = `Другие ваши сделки (${deals.length})`;
            popover.appendChild(header);

            const list = document.createElement('div');
            list.className = 'priority-deals-popover__list';

            for (const deal of deals) {
                const cfg = this.statusConfig[deal.status] || STATUS_CONFIG[deal.status];
                const textColor = getAccessibleTextColor(cfg.color);

                const item = document.createElement('a');
                item.className = 'priority-deals-popover__item';
                item.href = deal.leadUrl || (deal.leadId ? `/leads/detail/${deal.leadId}` : '#');
                item.target = '_blank';
                item.rel = 'noopener noreferrer';
                item.addEventListener('click', (e) => e.stopPropagation());

                const info = document.createElement('div');
                info.className = 'priority-deals-popover__info';

                const nameEl = document.createElement('div');
                nameEl.className = 'priority-deals-popover__name';
                nameEl.textContent = deal.name;
                nameEl.title = deal.name;
                info.appendChild(nameEl);

                if (deal.directionAndFunnel) {
                    const funnelEl = document.createElement('div');
                    funnelEl.className = 'priority-deals-popover__funnel';
                    funnelEl.textContent = deal.directionAndFunnel;
                    info.appendChild(funnelEl);
                }

                const statusEl = document.createElement('span');
                statusEl.className = 'priority-deals-popover__status';
                statusEl.style.backgroundColor = cfg.color;
                statusEl.style.color = textColor;
                statusEl.innerHTML = `${getIcon(cfg.icon, 11)} <span>${cfg.label}</span>`;

                item.appendChild(info);
                item.appendChild(statusEl);
                list.appendChild(item);
            }

            popover.appendChild(list);
        }

        if (colleagueDeals.length > 0) {
            const cHeader = document.createElement('div');
            cHeader.className = 'priority-deals-popover__header';
            if (deals.length > 0) cHeader.style.marginTop = '4px';
            cHeader.textContent = `Активные сделки коллег (${colleagueDeals.length})`;
            popover.appendChild(cHeader);

            const cList = document.createElement('div');
            cList.className = 'priority-deals-popover__list';

            for (const deal of colleagueDeals) {
                const item = document.createElement('a');
                item.className = 'priority-deals-popover__item';
                item.href = deal.leadUrl;
                item.target = '_blank';
                item.rel = 'noopener noreferrer';
                item.addEventListener('click', (e) => e.stopPropagation());

                const info = document.createElement('div');
                info.className = 'priority-deals-popover__info';

                const nameEl = document.createElement('div');
                nameEl.className = 'priority-deals-popover__name';
                nameEl.textContent = deal.name;
                nameEl.title = deal.name;
                info.appendChild(nameEl);

                const subEl = document.createElement('div');
                subEl.className = 'priority-deals-popover__funnel';
                subEl.textContent = deal.directionAndFunnel;
                info.appendChild(subEl);

                const badgeEl = document.createElement('span');
                badgeEl.className = 'priority-deals-popover__status';
                badgeEl.style.backgroundColor = '#ede9fe';
                badgeEl.style.color = '#5b21b6';
                badgeEl.textContent = 'Коллега';

                item.appendChild(info);
                item.appendChild(badgeEl);
                cList.appendChild(item);
            }

            popover.appendChild(cList);
        }

        document.body.appendChild(popover);

        const rect = anchor.getBoundingClientRect();
        const popRect = popover.getBoundingClientRect();

        let left = rect.left;
        if (left + popRect.width > window.innerWidth - 12) {
            left = Math.max(12, window.innerWidth - popRect.width - 12);
        }

        let top = rect.bottom + 6;
        if (top + popRect.height > window.innerHeight - 12 && rect.top > popRect.height + 12) {
            top = rect.top - popRect.height - 6;
        }

        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;

        popover.addEventListener('mouseenter', () => {
            if (this.popoverHideTimer) {
                clearTimeout(this.popoverHideTimer);
                this.popoverHideTimer = null;
            }
        });
        popover.addEventListener('mouseleave', () => {
            if (this.popoverHideTimer) clearTimeout(this.popoverHideTimer);
            this.popoverHideTimer = setTimeout(() => {
                this.hideDealsPopover();
            }, 220);
        });

        this.activePopover = popover;
    }

    private hideDealsPopover(): void {
        if (this.popoverHideTimer) {
            clearTimeout(this.popoverHideTimer);
            this.popoverHideTimer = null;
        }
        this.activePopover?.remove();
        this.activePopover = null;
    }

    private removeBadges(element: HTMLElement): void {
        element.querySelector(`.${this.BADGE_CLASS}`)?.remove();
        element.querySelector(`.${this.COUNT_BADGE_CLASS}`)?.remove();
        element.querySelector('.priority-badge-ai')?.remove();
        element.querySelector('.priority-badge-ai-separator')?.remove();
        element.querySelector('.priority-kodeks-shield')?.remove();
        const prev = element.previousElementSibling;
        if (prev && prev.classList.contains('priority-kodeks-shield')) {
            prev.remove();
        }

        if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') {
            const next = element.nextElementSibling;
            if (next && next.classList.contains(this.BADGES_WRAPPER_CLASS)) {
                next.remove();
            }
        }
    }
}
