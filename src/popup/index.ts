import { STATUS_ORDER } from '../shared/statuses';
import { STORAGE_KEYS } from '../shared/constants';
import type { ClientStatus, StatusConfig } from '../shared/types';
import { StorageService } from '../shared/storage';
import { StatusConfigService, mergeStatusConfig } from '../shared/status-config.service';
import { applyTheme } from '../shared/utils/theme';
import { injectDataIcons, getStatusIconBox } from '../shared/icons';

// ====POPUP APP==============================================

class PopupApp {
    private storage = new StorageService();
    private statusConfigService = new StatusConfigService();
    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();

    // Глобальный профиль (из настроек)
    private profileStatuses: string[] = [];

    // Локальные галочки (только для быстрого скрытия)
    private visibleStatuses: string[] = [];

    async init(): Promise<void> {
        injectDataIcons();
        await applyTheme();
        this.renderVersion();
        this.statusConfig = await this.statusConfigService.getConfig();
        await this.loadSettings();
        await this.renderDateGrouping();
        await this.renderStats();
        this.addEventListeners();
        this.setupStorageListener();
    }

    private renderVersion(): void {
        const version = chrome.runtime.getManifest().version;
        const el = document.getElementById('popupVersion');
        if (el) el.textContent = `v${version}`;
    }

    private async loadSettings(): Promise<void> {
        const profileRes = await chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses);
        this.profileStatuses = (profileRes[STORAGE_KEYS.highlightedStatuses] as string[]) || [...STATUS_ORDER, 'wild', 'unknown'];

        const quickRes = await chrome.storage.local.get(STORAGE_KEYS.quickFilterStatuses);
        const savedQuick = quickRes[STORAGE_KEYS.quickFilterStatuses] as string[] | undefined;

        if (savedQuick) {
            this.visibleStatuses = savedQuick.filter(s => this.profileStatuses.includes(s));
        } else {
            this.visibleStatuses = [...this.profileStatuses];
        }
    }

    private async renderDateGrouping(): Promise<void> {
        const result = await chrome.storage.local.get([
            STORAGE_KEYS.groupTasksByDate,
            STORAGE_KEYS.showKodeksInTodo
        ]);
        const groupTasksByDate = result[STORAGE_KEYS.groupTasksByDate] === true;
        const showKodeksInTodo = result[STORAGE_KEYS.showKodeksInTodo] !== false;

        const toggle = document.getElementById('groupTasksByDateToggle') as HTMLInputElement;
        if (toggle) {
            toggle.checked = groupTasksByDate;
            toggle.addEventListener('change', async () => {
                await chrome.storage.local.set({ [STORAGE_KEYS.groupTasksByDate]: toggle.checked });
            });
        }

        const kodeksToggle = document.getElementById('showKodeksInTodoToggle') as HTMLInputElement;
        if (kodeksToggle) {
            kodeksToggle.checked = showKodeksInTodo;
            kodeksToggle.addEventListener('change', async () => {
                await chrome.storage.local.set({ [STORAGE_KEYS.showKodeksInTodo]: kodeksToggle.checked });
            });
        }
    }

    private async renderStats(): Promise<void> {
        const container = document.getElementById('popupStats');
        if (!container) return;

        const allClients = await this.storage.getAllClients();
        const clients = allClients.filter((c) => !c.isInactive);
        container.innerHTML = '';

        const groups: { statuses: ClientStatus[]; isCold?: boolean }[] = [
            { statuses: ['new'] },
            { statuses: ['hot', 'warm'] },
            { statuses: ['active', 'renewal'] },
            {
                statuses: ['cold_competitor_software', 'cold_competitor_dealer', 'cold_refusal_demo', 'cold_refusal_start', 'passive'],
                isCold: true
            },
            { statuses: ['unclear', 'dead', 'not_target'] }
        ];

        groups.forEach(group => {
            const allowedGroupStatuses = group.statuses.filter(s => this.profileStatuses.includes(s));
            if (allowedGroupStatuses.length === 0) return;

            const groupEl = document.createElement('div');
            groupEl.className = 'popup-status-group';
            if (group.isCold) {
                groupEl.classList.add('popup-status-group--cold');
            }

            const gridEl = document.createElement('div');
            gridEl.className = 'popup-status-group-grid';

            allowedGroupStatuses.forEach((status) => {
                const config = this.statusConfig[status];
                const count = clients.filter((c) => c.status === status).length;
                const isChecked = this.visibleStatuses.includes(status);

                const row = document.createElement('label');
                row.className = 'popup-stat-row';
                row.innerHTML = `
                    <input type="checkbox" class="popup-stat-checkbox" value="${status}" ${isChecked ? 'checked' : ''}>
                    ${getStatusIconBox(config, { boxSize: 22, iconSize: 13 })}
                    <span class="popup-stat-label" title="${config.label}">${config.label}</span>
                    <span class="popup-stat-count">${count}</span>
                `;

                const checkbox = row.querySelector('input') as HTMLInputElement;
                checkbox.addEventListener('change', () => {
                    if (checkbox.checked) {
                        if (!this.visibleStatuses.includes(status)) {
                            this.visibleStatuses.push(status);
                        }
                    } else {
                        this.visibleStatuses = this.visibleStatuses.filter(s => s !== status);
                    }
                    void this.saveQuickFilter();
                });

                gridEl.appendChild(row);
            });

            groupEl.appendChild(gridEl);
            container.appendChild(groupEl);
        });

        const total = document.createElement('div');
        total.className = 'popup-stat-total';
        total.innerHTML = `<span>Всего клиентов</span><strong>${clients.length}</strong>`;
        container.appendChild(total);
    }

    private async saveQuickFilter(): Promise<void> {
        const toSave = Array.from(new Set([...this.visibleStatuses, 'wild', 'unknown']));
        await chrome.storage.local.set({ [STORAGE_KEYS.quickFilterStatuses]: toSave });
    }

    private setupStorageListener(): void {
        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace !== 'local') return;

            if (changes[STORAGE_KEYS.customStatusColors]) {
                this.statusConfig = mergeStatusConfig(changes[STORAGE_KEYS.customStatusColors].newValue);
                void this.renderStats();
            }

            if (changes[STORAGE_KEYS.highlightedStatuses]) {
                this.profileStatuses = changes[STORAGE_KEYS.highlightedStatuses].newValue || [];
                this.visibleStatuses = [...this.profileStatuses];
                void this.renderStats();
            }
        });
    }

    private addEventListeners(): void {
        document.getElementById('openAnalyticsBtn')?.addEventListener('click', () => {
            void chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#analytics') });
            window.close();
        });

        document.getElementById('openMonitoringBtn')?.addEventListener('click', () => {
            void chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#monitoring') });
            window.close();
        });

        document.getElementById('openSettingsBtn')?.addEventListener('click', () => {
            void chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#settings') });
            window.close();
        });

        document.getElementById('helpBtn')?.addEventListener('click', () => {
            void chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#features') });
            window.close();
        });

        document.getElementById('selectAllBtn')?.addEventListener('click', () => {
            this.visibleStatuses = [...this.profileStatuses];
            void this.saveQuickFilter();
            void this.renderStats();
        });

        document.getElementById('deselectAllBtn')?.addEventListener('click', () => {
            this.visibleStatuses = [];
            void this.saveQuickFilter();
            void this.renderStats();
        });
    }
}

// ====BOOTSTRAP===============================================

document.addEventListener('DOMContentLoaded', () => {
    const app = new PopupApp();
    void app.init();
});
