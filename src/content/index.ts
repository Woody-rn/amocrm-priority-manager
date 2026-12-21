import type { ClientStatus, StatusConfig } from '../shared/types';
import type { PageType } from '../shared/constants';
import { STORAGE_KEYS, URL_PATTERNS, SIDEBAR_DEFAULT_WIDTH } from '../shared/constants';
import { STATUS_ORDER } from '../shared/statuses';
import { StorageService } from '../shared/storage';
import { SettingsService } from '../shared/settings';
import { StatusConfigService, mergeStatusConfig } from '../shared/status-config.service';
import { buildClientIndexes } from '../shared/utils/build-client-indexes';
import { extractLeadIdFromElement, extractNameFromElement } from '../shared/utils/parsers';
import { StatusResolver } from './status-resolver';
import { Highlighter } from './highlighter';
import { QuickPanel } from './quick-panel';
import { SidebarHandle } from './sidebar-handle';
import { ExtractorFactory } from './extractors/ExtractorFactory';
import type { IClientExtractor } from './extractors/IClientExtractor';
import { DiagnosticsService } from '../shared/diagnostics';
import { groupListRowsByDate } from './date-grouper';
import { AiPanel } from './ai-panel';
import { AmoApiService } from '../shared/amo-api.service';
import { SyncToast } from './sync-toast';
import { KodeksStorageService } from '../shared/kodeks-storage.service';
import { KODEKS_CONFIG } from '../shared/constants';
import { attachCallTranscribeButtons } from './call-transcriber';
import { clearNostroyWidget, renderNostroyWidgetForInn } from './nostroy-widget';
import { clearNoprizWidget, renderNoprizWidgetForInn } from './nopriz-widget';
import { clearKodeksWidget, renderKodeksWidgetForInn } from './kodeks-widget';



class ContentApp {
    private storage = new StorageService();
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();
    private highlighter = new Highlighter();
    private quickPanel = new QuickPanel((leadId, clientName, status) =>
        this.handleStatusSelect(leadId, clientName, status)
    );
    private diag = new DiagnosticsService('content');
    private aiPanel = new AiPanel();

    private kodeksStorage = new KodeksStorageService();

    private extractor: IClientExtractor | null = null;
    private resolver: StatusResolver | null = null;
    private domObserver: MutationObserver | null = null;
    private pageLoaderObserver: MutationObserver | null = null;

    private amoApi = new AmoApiService();
    private syncToast = new SyncToast();
    private isApiSyncing = false;

    private lastSingleSyncLeadId: string | null = null;
    private lastSingleSyncAt = 0;


    // Настройки
    private highlightedStatuses: string[] = [];
    private quickFilterStatuses: string[] = [];
    private groupTasksByDate = false;
    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();

    // Защита от гонок
    private isRefreshing = false;
    private pendingRefresh = false;
    private lastUrl = location.href;

    // Защита от двойного срабатывания спиннера
    private loaderDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    private wasLoading = false;

    async init(): Promise<void> {
        this.diag.log('INIT started');

        await this.loadStatusConfig();
        await this.loadKodeksRegistry();
        await this.loadVisibilitySettings();
        await this.syncAppSettings();
        await this.createHandle();
        await this.refresh();
        attachCallTranscribeButtons();
        void this.checkAndRunAutoSync();
        void this.checkAndRunKodeksDailySync();
        this.setupWindowMessageListener();

        this.diag.log('Initial refresh done');
        this.startDomObserver();
        this.startPageLoaderObserver();

        this.addEventListeners();
        this.setupBackgroundListener();
        this.setupStorageListener();
        const batchRes = await chrome.storage.local.get(STORAGE_KEYS.kodeksBatchState);
        if (batchRes[STORAGE_KEYS.kodeksBatchState]) {
            this.syncToast.updateKodeksBatch(batchRes[STORAGE_KEYS.kodeksBatchState], () => {
                void chrome.runtime.sendMessage({ action: 'kodeksStopBatch' });
            });
        }

        this.diag.log('INIT complete');
    }

    // ====SETTINGS & THEME=====================================

    private async loadStatusConfig(): Promise<void> {
        this.statusConfig = await this.statusConfigService.getConfig();
        this.applyStatusConfig();
    }

    private applyStatusConfig(): void {
        this.highlighter.setStatusConfig(this.statusConfig);
        this.quickPanel.setStatusConfig(this.statusConfig);
        this.aiPanel.setStatusConfig(this.statusConfig);
    }

    private async loadVisibilitySettings(): Promise<void> {
        const res = await chrome.storage.local.get([
            STORAGE_KEYS.highlightedStatuses,
            STORAGE_KEYS.quickFilterStatuses,
            STORAGE_KEYS.groupTasksByDate,
            STORAGE_KEYS.showKodeksInTodo
        ]);

        this.highlightedStatuses = (res[STORAGE_KEYS.highlightedStatuses] as string[]) || [...STATUS_ORDER, 'wild', 'unknown'];
        this.quickFilterStatuses = (res[STORAGE_KEYS.quickFilterStatuses] as string[]) || [...this.highlightedStatuses];
        this.groupTasksByDate = res[STORAGE_KEYS.groupTasksByDate] === true;
        this.highlighter.setShowKodeksInTodo(res[STORAGE_KEYS.showKodeksInTodo] !== false);
    }

    private setupStorageListener(): void {
        chrome.storage.onChanged.addListener((changes, namespace) => {
            if (namespace !== 'local') return;

            if (changes[STORAGE_KEYS.kodeksRegistry]) {
                const nextRegistry = changes[STORAGE_KEYS.kodeksRegistry].newValue || {};
                this.highlighter.setKodeksRegistry(nextRegistry);
                this.render();
                const currentLeadId = location.href.match(/\/leads\/detail\/(\d+)/)?.[1];
                if (currentLeadId) {
                    void this.storage.getClientByLeadId(currentLeadId).then((c) => {
                        if (c?.originalCompanyINN) {
                            renderKodeksWidgetForInn(c.originalCompanyINN, nextRegistry);
                        }
                    });
                }
            }

            if (changes[STORAGE_KEYS.showKodeksInTodo]) {
                this.highlighter.setShowKodeksInTodo(changes[STORAGE_KEYS.showKodeksInTodo].newValue !== false);
                this.render();
            }
            if (changes[STORAGE_KEYS.kodeksBatchState]) {
                this.syncToast.updateKodeksBatch(changes[STORAGE_KEYS.kodeksBatchState].newValue, () => {
                    void chrome.runtime.sendMessage({ action: 'kodeksStopBatch' });
                });
            }
            if (changes[STORAGE_KEYS.customStatusColors]) {
                this.statusConfig = mergeStatusConfig(changes[STORAGE_KEYS.customStatusColors].newValue);
                this.applyStatusConfig();
                this.render();
            }

            if (changes[STORAGE_KEYS.settings]) {
                void this.syncAppSettings().then(() => {
                    this.render();
                });
            }

            if (changes[STORAGE_KEYS.highlightedStatuses]) {
                this.highlightedStatuses = changes[STORAGE_KEYS.highlightedStatuses].newValue || [];
                this.quickFilterStatuses = [...this.highlightedStatuses];
                this.render();
            }

            if (changes[STORAGE_KEYS.quickFilterStatuses]) {
                this.quickFilterStatuses = changes[STORAGE_KEYS.quickFilterStatuses].newValue || [];
                this.render();
            }

            if (changes[STORAGE_KEYS.groupTasksByDate]) {
                this.groupTasksByDate = changes[STORAGE_KEYS.groupTasksByDate].newValue === true;
                this.render();
            }
        });
    }

    private async loadKodeksRegistry(): Promise<void> {
        const registry = await this.kodeksStorage.getRegistry();
        this.highlighter.setKodeksRegistry(registry);
    }

    private async checkAndRunKodeksDailySync(): Promise<void> {
        const [clients, registry, storageData, settings] = await Promise.all([
            this.storage.getAllClients(),
            this.kodeksStorage.getRegistry(),
            chrome.storage.local.get([STORAGE_KEYS.lastKodeksSyncAt, 'kodeksSyncLockUntil']),
            this.settingsService.getSettings()
        ]);

        if (!settings.kodeksAutoSyncEnabled) return;

        const lockUntil = (storageData.kodeksSyncLockUntil as number) || 0;
        if (Date.now() < lockUntil) return;

        const lastSync = (storageData[STORAGE_KEYS.lastKodeksSyncAt] as number) || 0;
        if (Date.now() - lastSync < KODEKS_CONFIG.autoSyncIntervalMs) return;

        const innsToCheck = this.kodeksStorage.collectInnsForDailySync(clients, registry);

        if (innsToCheck.length === 0) {
            await chrome.storage.local.set({ [STORAGE_KEYS.lastKodeksSyncAt]: Date.now() });
            return;
        }

        await chrome.storage.local.set({
            kodeksSyncLockUntil: Date.now() + 30_000,
            [STORAGE_KEYS.lastKodeksSyncAt]: Date.now()
        });

        try {
            await chrome.runtime.sendMessage({
                action: 'kodeksStartBatch',
                inns: innsToCheck,
                silent: true
            });
        } finally {
            await chrome.storage.local.remove('kodeksSyncLockUntil');
        }
    }

    // ====REFRESH==============================================

    private async refresh(): Promise<void> {
        const textarea = document.querySelector('textarea#person_n') as HTMLTextAreaElement | null;
        attachCallTranscribeButtons();

        if (textarea) {
            const urlLeadId = location.href.match(/\/leads\/detail\/(\d+)/)?.[1] || null;
            const detailLeadId = urlLeadId || extractLeadIdFromElement(textarea);
            this.aiPanel.setLeadId(detailLeadId);
            if (detailLeadId) {
                void this.syncSingleDealOnOpen(detailLeadId);
                void this.updateRegistryWidgetsForLead(detailLeadId);
            } else {
                clearKodeksWidget();
                clearNostroyWidget();
                clearNoprizWidget();
            }
        } else {
            this.aiPanel.destroy();
            clearKodeksWidget();
            clearNostroyWidget();
            clearNoprizWidget();
        }

        if (this.isRefreshing) {
            this.pendingRefresh = true;
            return;
        }

        this.isRefreshing = true;
        try {
            let pageType = this.detectPage();

            if (document.querySelector('textarea#person_n') && pageType !== 'leadsDetail') {
                pageType = 'leadsDetail';
            }

            if (!pageType) return;

            this.highlighter.setPageType(pageType);
            this.extractor = ExtractorFactory.create(pageType);

            const allClients = await this.storage.getAllClients();
            const activeClients = allClients.filter((c) => !c.isInactive);
            const indexes = buildClientIndexes(activeClients);

            this.resolver = new StatusResolver(indexes, pageType);

            this.render();
        } catch (e) {
            this.diag.error('REFRESH failed', e);
        } finally {
            this.isRefreshing = false;
            if (this.pendingRefresh) {
                this.pendingRefresh = false;
                await this.refresh();
            }
        }
    }

    private render(attempt = 0): void {
        if (!this.extractor || !this.resolver) return;

        this.domObserver?.disconnect();
        try {
            this.highlighter.clearAll();
            const elements = this.extractor.findElements();

            if (elements.length === 0) {
                if (attempt < 3) {
                    setTimeout(() => this.render(attempt + 1), 300);
                }
                return;
            }

            for (const element of elements) {
                const clientName = extractNameFromElement(element);
                if (!clientName) continue;

                const leadId = extractLeadIdFromElement(element);
                const status = this.resolver.resolve(leadId);
                const client = this.resolver.getClient(leadId);

                if (this.quickFilterStatuses.includes(status)) {
                    const otherDealsCount = client
                        ? this.resolver.getOtherDealsCount(client, client.directionAndFunnel)
                        : 0;

                    this.highlighter.apply(element, status, client, clientName, otherDealsCount, leadId);
                } else {
                    this.highlighter.clear(element);
                }
            }

            if (this.groupTasksByDate && this.detectPage() === 'todo') {
                groupListRowsByDate();
            } else {
                document.querySelectorAll('.custom-date-separator').forEach((el) => el.classList.remove('custom-date-separator'));
            }

            const firstEl = elements[0];
            if (!firstEl.dataset.clientName && attempt < 3) {
                const hasVisible = elements.some((el) => el.checkVisibility({
                    checkOpacity: true,
                    checkVisibilityCSS: true
                }));
                if (hasVisible) {
                    setTimeout(() => this.render(attempt + 1), 300);
                }
            }
        } finally {
            setTimeout(() => {
                this.startDomObserver();
            }, 50);
        }
    }

    // ====OBSERVERS============================================

    private startPageLoaderObserver(): void {
        if (this.pageLoaderObserver) this.pageLoaderObserver.disconnect();

        const loader = document.getElementById('page_change_progress');
        if (!loader) {
            setTimeout(() => this.startPageLoaderObserver(), 1000);
            return;
        }

        this.pageLoaderObserver = new MutationObserver(() => {
            const isStopped = loader.classList.contains('stopped');

            if (!isStopped) {
                this.wasLoading = true;
                if (this.loaderDebounceTimer) {
                    clearTimeout(this.loaderDebounceTimer);
                    this.loaderDebounceTimer = null;
                }
                return;
            }

            if (!this.wasLoading) return;

            this.wasLoading = false;
            if (this.loaderDebounceTimer) clearTimeout(this.loaderDebounceTimer);
            this.loaderDebounceTimer = setTimeout(() => {
                this.loaderDebounceTimer = null;
                void this.refresh();
            }, 300);
        });

        this.pageLoaderObserver.observe(loader, { attributes: true, attributeFilter: ['class'] });
    }

    private startDomObserver(): void {
        if (this.domObserver) this.domObserver.disconnect();

        this.domObserver = new MutationObserver((mutations) => {
            const hasCallNotes = mutations.some((m) =>
                Array.from(m.addedNodes).some((node) => {
                    if (node.nodeType !== 1) return false;
                    const el = node as HTMLElement;
                    return (
                        el.matches?.('.feed-note__call-content') ||
                        Boolean(el.querySelector?.('.feed-note__call-content'))
                    );
                })
            );
            if (hasCallNotes) {
                attachCallTranscribeButtons();
            }

            if (this.isRefreshing) return;
            if (!this.extractor) return;

            const hasNewRows = mutations.some((m) =>
                Array.from(m.addedNodes).some((node) =>
                    node.nodeType === 1 &&
                    (node as HTMLElement).querySelector?.('a.js-navigate-link, textarea#person_n')
                )
            );

            if (hasNewRows) {
                void this.refresh();
            } else {
                const elements = this.extractor.findElements();
                if (elements.length > 0 && !elements[0].dataset.clientName) {
                    this.render();
                }
            }
        });

        this.domObserver.observe(document.body, { childList: true, subtree: true });
    }

    // ====EVENTS===============================================

    private addEventListeners(): void {
        document.addEventListener('mouseover', (e) => {
            const element = (e.target as HTMLElement).closest('a.js-navigate-link, textarea#person_n') as HTMLElement | null;
            if (element && element.dataset.clientName && element.dataset.status) {
                this.quickPanel.show(
                    element,
                    element.dataset.leadId || extractLeadIdFromElement(element),
                    element.dataset.clientName,
                    element.dataset.status as ClientStatus,
                    this.highlightedStatuses
                );
            }
        });

        document.addEventListener('mouseout', (e) => {
            const element = (e.target as HTMLElement).closest('a.js-navigate-link, textarea#person_n');
            if (element) this.quickPanel.hideWithDelay();
        });

        document.addEventListener('click', (e) => {
            if (!(e.target as HTMLElement).closest('.quick-panel')) {
                this.quickPanel.hide();
            }
        });
    }

    private setupBackgroundListener(): void {
        chrome.runtime.onMessage.addListener((message) => {
            if (message.action === 'urlChanged') {
                void this.handleUrlChange(message.url);
            }
        });
    }

    private async handleUrlChange(url: string): Promise<void> {
        if (url === this.lastUrl) return;
        this.lastUrl = url;

        const newPageType = this.detectPageByUrl(url);
        if (newPageType === null) return;

        this.domObserver?.disconnect();
        this.highlighter.clearAll();
        clearKodeksWidget();
        clearNostroyWidget();
        clearNoprizWidget();

        setTimeout(() => {
            void this.refresh();
        }, 800);
    }

    private async handleStatusSelect(
        leadId: string | null,
        clientName: string,
        status: ClientStatus
    ): Promise<void> {
        const candidates = Array.from(
            document.querySelectorAll('a.js-navigate-link, textarea#person_n')
        ) as HTMLElement[];

        const element =
            (leadId && candidates.find((el) => (el.dataset.leadId || extractLeadIdFromElement(el)) === leadId)) ||
            candidates.find((el) => el.dataset.clientName === clientName) ||
            null;

        const targetLeadId = leadId || (element ? extractLeadIdFromElement(element) : null);
        if (!targetLeadId) return;

        const client = await this.storage.getClientByLeadId(targetLeadId);

        if (client) {
            client.status = status;
            await this.storage.saveClient(client);
        } else {
            const apiClient = await this.amoApi.fetchSingleDeal(targetLeadId);
            if (apiClient) {
                apiClient.status = status;
                await this.storage.saveClient(apiClient);
            } else if (element && this.extractor) {
                const newClient = this.extractor.extractClient(element);
                if (newClient) {
                    newClient.status = status;
                    await this.storage.saveClient(newClient);
                }
            }
        }

        await this.refresh();
    }

    private detectPage(): PageType | null {
        if (document.querySelector('textarea#person_n')) return 'leadsDetail';
        return this.detectPageByUrl(location.href);
    }


    private detectPageByUrl(url: string): PageType | null {
        if (URL_PATTERNS.todo.test(url)) return 'todo';
        if (URL_PATTERNS.leadsDetail.test(url)) return 'leadsDetail';
        if (URL_PATTERNS.leadsList.test(url)) return 'leadsList';
        return null;
    }

    // ====HANDLE===============================================

    private async createHandle(): Promise<void> {
        const handle = new SidebarHandle(
            () => this.getSavedHandlePosition(),
            (top) => this.saveHandlePosition(top),
            () => this.getSavedSidebarWidth(),
            (width) => this.saveSidebarWidth(width),
            () => {
                if (this.aiPanel.openFromHandle()) return;

                const textarea = document.querySelector('textarea#person_n') as HTMLTextAreaElement | null;
                const fallbackLeadId =
                    (textarea ? extractLeadIdFromElement(textarea) : null) ||
                    location.href.match(/\/leads\/detail\/(\d+)/)?.[1] ||
                    null;

                if (fallbackLeadId) {
                    this.aiPanel.setLeadId(fallbackLeadId);
                    if (this.aiPanel.openFromHandle()) return;
                }

                this.syncToast.showInfo('Откройте карточку любой сделки, чтобы запустить ИИ-анализ');
            }
        );
        await handle.create();
    }

    private async getSavedHandlePosition(): Promise<number> {
        const result = await chrome.storage.local.get(STORAGE_KEYS.handlePosition);
        return (result[STORAGE_KEYS.handlePosition] as number) || 200;
    }

    private async saveHandlePosition(top: number): Promise<void> {
        await chrome.storage.local.set({ [STORAGE_KEYS.handlePosition]: top });
    }

    private async getSavedSidebarWidth(): Promise<number> {
        const result = await chrome.storage.local.get(STORAGE_KEYS.sidebarWidth);
        return (result[STORAGE_KEYS.sidebarWidth] as number) || SIDEBAR_DEFAULT_WIDTH;
    }

    private async saveSidebarWidth(width: number): Promise<void> {
        await chrome.storage.local.set({ [STORAGE_KEYS.sidebarWidth]: width });
    }

    private async syncAppSettings(): Promise<void> {
        const settings = await this.settingsService.getSettings();
        this.highlighter.setHighlightOpacity(settings.highlightOpacity);

        let resolvedTheme: 'light' | 'dark' = 'light';
        if (settings.theme === 'dark') {
            resolvedTheme = 'dark';
        } else if (settings.theme === 'system') {
            resolvedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        this.quickPanel.setTheme(resolvedTheme);
    }

    private async checkAndRunAutoSync(): Promise<void> {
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
                await this.syncDealsViaApi(false);
            } finally {
                await chrome.storage.local.remove('amoSyncLockUntil');
            }
        }
    }

    private async syncSingleDealOnOpen(leadId: string): Promise<void> {
        // Не дёргаем API повторно для той же сделки чаще раза в 15 секунд
        if (this.lastSingleSyncLeadId === leadId && Date.now() - this.lastSingleSyncAt < 15_000) {
            return;
        }
        this.lastSingleSyncLeadId = leadId;
        this.lastSingleSyncAt = Date.now();

        try {
            // Обновляем только сделки, которые уже есть в вашей базе (чужие Wild не трогаем)
            const existing = await this.storage.getClientByLeadId(leadId);
            if (!existing) return;

            const freshDeal = await this.amoApi.fetchSingleDeal(leadId);
            if (!freshDeal) return;

            // saveNewClients refreshобновит название, воронку, компанию и ИНН только если они изменились,
            // сохранив ваш статус и результаты ИИ-анализа
            await this.storage.saveNewClients([freshDeal], false);
        } catch (e) {
            this.diag.warn('Single deal sync on open failed', { leadId, error: e });
        }
    }

    public async syncDealsViaApi(showUi: boolean): Promise<void> {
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
            await this.refresh();

            if (showUi) {
                this.syncToast.showSuccess(`База готова (${deals.length} сделок). Можно работать!`);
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

    private setupWindowMessageListener(): void {
        window.addEventListener('message', (event) => {
            if (event.data?.type === 'AMO_MANUAL_SYNC') {
                void this.syncDealsViaApi(true);
            }
        });
    }

    private async updateRegistryWidgetsForLead(leadId: string): Promise<void> {
        try {
            let client = await this.storage.getClientByLeadId(leadId);
            if (!client?.originalCompanyINN) {
                const fetched = await this.amoApi.fetchSingleDeal(leadId);
                if (fetched) client = fetched;
            }

            const currentUrlLeadId = location.href.match(/\/leads\/detail\/(\d+)/)?.[1];
            if (currentUrlLeadId && currentUrlLeadId !== leadId) return;

            const inn = client?.originalCompanyINN;
            const registry = await this.kodeksStorage.getRegistry();
            renderKodeksWidgetForInn(inn, registry);

            await Promise.all([
                renderNostroyWidgetForInn(inn),
                renderNoprizWidgetForInn(inn)
            ]);

        } catch (e) {
            this.diag.warn('SRO widgets update failed', { leadId, error: e });
        }
    }
}

// ====BOOTSTRAP===============================================

const app = new ContentApp();
void app.init();
