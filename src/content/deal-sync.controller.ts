import { STORAGE_KEYS } from '../shared/constants';
import { StorageService } from '../shared/storage';
import { SettingsService } from '../shared/settings';
import { AmoApiService } from '../shared/amo-api.service';
import { DiagnosticsService } from '../shared/diagnostics';
import { SyncToast } from './sync-toast';

export class DealSyncController {
    private storage = new StorageService();
    private settingsService = new SettingsService();
    private amoApi = new AmoApiService();
    private isApiSyncing = false;
    private lastSingleSyncLeadId: string | null = null;
    private lastSingleSyncAt = 0;

    constructor(
        private syncToast: SyncToast,
        private diag: DiagnosticsService,
        private onDealsUpdated: () => Promise<void>
    ) {}

    setupWindowListener(): void {
        window.addEventListener('message', (event) => {
            if (event.data?.type === 'AMO_MANUAL_SYNC') {
                void this.syncAllDeals(true);
            }
        });
    }

    async checkAndRunAutoSync(): Promise<void> {
        const [clients, storageData, settings] = await Promise.all([
            this.storage.getAllClients(),
            chrome.storage.local.get([STORAGE_KEYS.lastApiSyncAt, 'amoSyncLockUntil']),
            this.settingsService.getSettings()
        ]);

        const lockUntil = (storageData.amoSyncLockUntil as number) || 0;
        if (Date.now() < lockUntil) return;

        const lastSync = (storageData[STORAGE_KEYS.lastApiSyncAt] as number) || 0;
        const isInitialLoad = clients.length === 0 || lastSync === 0;

        const intervalHours = settings.syncIntervalHours ?? 12;
        const intervalMs = intervalHours * 60 * 60 * 1000;
        const isExpired = intervalHours > 0 && Date.now() - lastSync > intervalMs;

        if (isInitialLoad || isExpired) {
            await chrome.storage.local.set({ amoSyncLockUntil: Date.now() + 60_000 });
            try {
                await this.syncAllDeals(false);
            } finally {
                await chrome.storage.local.remove('amoSyncLockUntil');
            }
        }
    }

    async syncSingleDealOnOpen(leadId: string): Promise<void> {
        if (this.lastSingleSyncLeadId === leadId && Date.now() - this.lastSingleSyncAt < 15_000) {
            return;
        }
        this.lastSingleSyncLeadId = leadId;
        this.lastSingleSyncAt = Date.now();

        try {
            const existing = await this.storage.getClientByLeadId(leadId);
            if (!existing) return;

            const freshDeal = await this.amoApi.fetchSingleDeal(leadId);
            if (!freshDeal) return;

            await this.storage.saveNewClients([freshDeal], false);
        } catch (e) {
            this.diag.warn('Single deal sync on open failed', { leadId, error: e });
        }
    }

    async syncAllDeals(showUi: boolean): Promise<void> {
        if (this.isApiSyncing) return;
        this.isApiSyncing = true;

        try {
            if (showUi) {
                this.syncToast.showProgress('Загрузка базы сделок из amoCRM...');
            }

            const existingClients = await this.storage.getAllClients();
            const deals = await this.amoApi.fetchAllActiveDeals(existingClients, (msg) => {
                if (showUi) this.syncToast.showProgress(msg);
            });

            await this.storage.saveNewClients(deals, true);
            await chrome.storage.local.set({ [STORAGE_KEYS.lastApiSyncAt]: Date.now() });
            await this.onDealsUpdated();

            if (showUi) {
                this.syncToast.showSuccess(`База готова (${deals.length} сделок). Можно работать!`);
            } else {
                this.syncToast.showSuccess(`База amoCRM обновлена (${deals.length} сделок)`, 3000);
            }

        } catch (e) {
            this.diag.error('API sync failed', e);
            if (showUi) {
                this.syncToast.showError(`Ошибка загрузки: ${(e as Error).message}`);
            }
        } finally {
            this.isApiSyncing = false;
        }
    }
}
