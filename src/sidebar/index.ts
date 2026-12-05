import type { Client, ClientStatus, StatusConfig, StatusGroup } from '../shared/types';
import { STORAGE_KEYS } from '../shared/constants';
import { StorageService } from '../shared/storage';
import { STATUS_ORDER } from '../shared/statuses';
import { SettingsService } from '../shared/settings';
import { StatusConfigService, mergeStatusConfig } from '../shared/status-config.service';
import { renderClients } from './render';
import {
    FiltersController,
    applyFilters,
    createDefaultFilterState,
    type FilterState
} from './filters';
import { applyTheme } from '../shared/utils/theme';
import { CollapsedStateService, type CollapsedState } from './collapsed-state.service';
import { DiagnosticsService } from '../shared/diagnostics';
import { injectDataIcons } from '../shared/icons';
import { KodeksStorageService } from '../shared/kodeks-storage.service';


// ====STORAGE FOR FILTERS====================================

interface SerializedFilterState {
    selectedStatuses: ClientStatus[];
    expandedGroups: string[];
    searchQuery: string;
}

async function loadFilterState(): Promise<FilterState> {
    const result = await chrome.storage.local.get(STORAGE_KEYS.filterState);
    const saved = result[STORAGE_KEYS.filterState] as SerializedFilterState | undefined;

    if (!saved) return createDefaultFilterState();

    return {
        selectedStatuses: new Set(saved.selectedStatuses || STATUS_ORDER),
        expandedGroups: new Set((saved.expandedGroups || []) as StatusGroup[]),
        searchQuery: saved.searchQuery || ''
    };
}

async function saveFilterState(state: FilterState): Promise<void> {
    const serialized: SerializedFilterState = {
        selectedStatuses: Array.from(state.selectedStatuses),
        expandedGroups: Array.from(state.expandedGroups),
        searchQuery: state.searchQuery
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.filterState]: serialized });
}

// ====SIDEBAR APP============================================

class SidebarApp {
    private storage = new StorageService();
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();
    private collapsedStateService = new CollapsedStateService();
    private diag = new DiagnosticsService('sidebar');
    private allClients: Client[] = [];
    private filterState: FilterState = createDefaultFilterState();
    private collapsedState: CollapsedState = { sections: {} };
    private filtersController: FiltersController | null = null;
    private baseUrl: string = '';
    private allowedStatuses: string[] = [];
    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();

    private kodeksStorage = new KodeksStorageService();

    async init(): Promise<void> {
        this.diag.log('Sidebar init started');
        injectDataIcons();
        await applyTheme();
        const settings = await this.settingsService.getSettings();
        this.baseUrl = settings.baseUrl;
        this.diag.setEnabled(settings.diagnosticsEnabled);

        this.statusConfig = await this.statusConfigService.getConfig();

        document.getElementById('syncDealsBtn')?.addEventListener('click', () => {
            window.parent.postMessage({ type: 'AMO_MANUAL_SYNC' }, '*');
        });


        // Загружаем профиль статусов
        const profileRes = await chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses);
        this.allowedStatuses = (profileRes[STORAGE_KEYS.highlightedStatuses] as string[]) || [...STATUS_ORDER, 'wild', 'unknown'];

        this.filterState = await loadFilterState();
        this.collapsedState = await this.collapsedStateService.getState();

        await this.refresh();
        this.setupFilters();
        this.setupToggles();
        this.setupStorageListener();
        this.diag.log('Sidebar init complete');
    }

    private async refresh(): Promise<void> {
        const all = await this.storage.getAllClients();
        this.allClients = all.filter((c) => !c.isInactive);
        this.diag.log('Sidebar refresh', { clientsCount: this.allClients.length });
        this.render();
        void this.renderRadarBanner();
    }

    private render(): void {
        this.renderClientsList();

        if (this.filtersController) {
            this.filtersController.render(this.allClients);
        }
    }

    private renderClientsList(): void {
        const clientsContainer = document.getElementById('clientsList');
        if (!clientsContainer) return;

        const filtered = applyFilters(this.allClients, this.filterState, this.allowedStatuses);

        renderClients(
            clientsContainer,
            filtered,
            this.filterState.searchQuery,
            this.baseUrl,
            {
                onStatusChange: (id, status) => this.handleStatusChange(id, status),
                onDelete: (id) => this.handleDelete(id)
            },
            this.statusConfig,
            this.allowedStatuses
        );
    }

    private setupFilters(): void {
        const filtersContainer = document.getElementById('filtersContainer');
        if (!filtersContainer) return;

        this.filtersController = new FiltersController(
            filtersContainer,
            this.filterState,
            {
                onChange: async (state, needsRerender) => {
                    this.filterState = state;
                    await saveFilterState(state);

                    this.renderClientsList();

                    if (needsRerender && this.filtersController) {
                        this.filtersController.render(this.allClients);
                    }
                },
                onExpandChange: async (state) => {
                    this.filterState = state;
                    await saveFilterState(state);
                }
            },
            this.allowedStatuses,
            this.statusConfig
        );

        this.filtersController.render(this.allClients);
    }

    private setupToggles(): void {
        const headers = document.querySelectorAll('.sidebar-section__header');

        headers.forEach(header => {
            const targetId = (header as HTMLElement).dataset.target;
            if (!targetId) return;

            const content = document.getElementById(targetId);
            const button = header.querySelector('.sidebar-section__toggle');
            if (!content || !button) return;

            const isCollapsed = this.collapsedState.sections[targetId] || false;
            content.style.display = isCollapsed ? 'none' : 'block';
            button.textContent = isCollapsed ? '▶' : '▼';

            header.addEventListener('click', () => {
                const isHidden = content.style.display === 'none';
                content.style.display = isHidden ? 'block' : 'none';
                button.textContent = isHidden ? '▼' : '▶';

                this.collapsedState.sections[targetId] = !isHidden;
                void this.collapsedStateService.saveState(this.collapsedState);
            });
        });
    }

    private async handleStatusChange(id: string, status: ClientStatus): Promise<void> {
        this.diag.log('Status change', { id, status });
        const client = await this.storage.getClientById(id);
        if (!client) return;

        client.status = status;
        await this.storage.saveClient(client);
    }

    private async handleDelete(id: string): Promise<void> {
        this.diag.log('Delete client', { id });
        await this.storage.deleteClient(id);
    }

    private setupStorageListener(): void {
        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace !== 'local') return;

            if (changes[STORAGE_KEYS.clients]) {
                void this.refresh();
            }

            if (changes[STORAGE_KEYS.kodeksRegistry]) {
                void this.renderRadarBanner();
            }

            if (changes[STORAGE_KEYS.settings]) {
                void applyTheme();
                void this.settingsService.getSettings().then(settings => {
                    this.diag.setEnabled(settings.diagnosticsEnabled);
                });
            }

            if (changes[STORAGE_KEYS.customStatusColors]) {
                this.statusConfig = mergeStatusConfig(changes[STORAGE_KEYS.customStatusColors].newValue);
                if (this.filtersController) {
                    this.setupFilters();
                }
                this.renderClientsList();
            }

            if (changes[STORAGE_KEYS.highlightedStatuses]) {
                this.allowedStatuses = changes[STORAGE_KEYS.highlightedStatuses].newValue || [];
                if (this.filtersController) {
                    this.setupFilters();
                }
                this.renderClientsList();
            }
        });
    }
    private async renderRadarBanner(): Promise<void> {
        const banner = document.getElementById('radarBanner');
        if (!banner) return;

        const registry = await this.kodeksStorage.getRegistry();
        const { soonFreeCount, ourExpiringCount } = this.kodeksStorage.getRadarSummary(
            this.allClients,
            registry
        );

        if (soonFreeCount === 0 && ourExpiringCount === 0) {
            banner.style.display = 'none';
            return;
        }

        const parts: string[] = [];
        if (soonFreeCount > 0) {
            parts.push(
                `<button type="button" class="sidebar-radar__link" data-radar-filter="soon_free">🔥 ${soonFreeCount} скоро освободятся</button>`
            );
        }
        if (ourExpiringCount > 0) {
            parts.push(
                `<button type="button" class="sidebar-radar__link" data-radar-filter="our_expiring">⏳ ${ourExpiringCount} истекает бронь</button>`
            );
        }

        banner.style.display = 'flex';
        banner.innerHTML = `
            <div class="sidebar-radar__links">
                <span>📡 <strong>Радар Кодекс (${KodeksStorageService.RADAR_HORIZON_DAYS} дн.):</strong></span>
                ${parts.join('<span>·</span>')}
            </div>
        `;

        banner.querySelectorAll<HTMLButtonElement>('[data-radar-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const filter = btn.dataset.radarFilter || 'soon_free';
                void chrome.tabs.create({
                    url: chrome.runtime.getURL(`options/options.html#monitoring?filter=${filter}`)
                });
            });
        });
    }

}

document.addEventListener('DOMContentLoaded', () => {
    const app = new SidebarApp();
    void app.init();
});
