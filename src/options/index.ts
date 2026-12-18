import { StorageService } from '../shared/storage';
import { type AiProviderType, DEFAULT_AI_SYSTEM_PROMPT, SettingsService, type Theme } from '../shared/settings';
import { AI_PRESETS } from '../shared/ai/presets';
import { STATUS_ORDER } from '../shared/statuses';
import { type CustomStatusColors, mergeStatusConfig, StatusConfigService } from '../shared/status-config.service';
import { applyTheme } from '../shared/utils/theme';
import type { ChangelogData, Client, ClientStatus, StatusConfig } from '../shared/types';
import { renderFeatures } from './components/render-features';
import { renderIntegration } from './components/render-integration';
import { renderHistory } from './components/render-history';
import { renderStatusProfile } from './components/render-status-profile';
import { setupCloudSection } from './components/render-cloud';
import { DiagnosticsService } from '../shared/diagnostics';
import { loadTableSettings, renderTable } from './components/render-table';
import { getIcon, injectDataIcons } from '../shared/icons';
import { AnalyticsChartRenderer, type AnalyticsChartType } from './components/render-analytics';
import { STORAGE_KEYS } from '../shared/constants';
import { type MonitoringFilter, renderMonitoring } from './components/render-monitoring';
import { KodeksStorageService } from '../shared/kodeks-storage.service';
import { showOptionsToast } from './components/toast';

class OptionsApp {
    private storage = new StorageService();
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();
    private diag = new DiagnosticsService('options');


    private kodeksStorage = new KodeksStorageService();
    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();

    private analyticsChart = new AnalyticsChartRenderer(this.statusConfig);
    private draftCustomColors: CustomStatusColors = {};
    private draftCheckedStatuses: Set<string> = new Set([...STATUS_ORDER, 'wild', 'unknown']);
    private draftHighlightOpacity = 0.15;

    async init(): Promise<void> {
        this.diag.log('Options init started');
        injectDataIcons();
        await applyTheme();
        this.renderVersion();
        this.setupSettingsSubTabs();

        this.draftCustomColors = await this.statusConfigService.getCustomColors();
        this.statusConfig = mergeStatusConfig(this.draftCustomColors);
        this.analyticsChart.setStatusConfig(this.statusConfig);


        await this.loadSettings();
        this.setupTabs();
        await this.renderMonitoringTab();
        this.checkHash();
        this.addEventListeners();
        await this.renderChart('heatmap');
        await this.renderTableTab();
        await this.updateDbMaintenanceStats();
        this.renderFeaturesAndHistory();
        this.renderIntegrationTab();
        await setupCloudSection(this.diag, {
            onDataRestored: async () => {
                await this.renderChart();
                await this.renderTableTab();
                await this.updateDbMaintenanceStats();
            }
        });
        this.diag.log('Options init complete');
    }

    private async renderMonitoringTab(initialFilter?: MonitoringFilter): Promise<void> {
        const container = document.getElementById('monitoringContainer');
        if (container) {
            await renderMonitoring(container, initialFilter);
        }
    }

    private renderVersion(): void {
        const version = chrome.runtime.getManifest().version;
        const el = document.getElementById('appVersion');
        if (el) el.textContent = `v${version}`;
    }

    private switchTab(tabName: string): void {
        const targetPanel = document.getElementById(`tab-${tabName}`);
        if (!targetPanel) return;

        const tabs = document.querySelectorAll('.options-tab');
        const panels = document.querySelectorAll('.options-panel');

        tabs.forEach((t) => {
            const isTarget = (t as HTMLElement).dataset.tab === tabName;
            t.classList.toggle('options-tab--active', isTarget);
        });

        panels.forEach((panel) => {
            (panel as HTMLElement).style.display = panel.id === `tab-${tabName}` ? 'block' : 'none';
        });

        if (tabName === 'settings') {
            this.autoResizePrompt();
        }

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    private checkHash(): void {
        const rawHash = window.location.hash.replace('#', '');
        if (!rawHash) return;

        const [tabName, queryStr] = rawHash.split('?');
        this.switchTab(tabName);

        if (tabName === 'monitoring' && queryStr) {
            const params = new URLSearchParams(queryStr);
            const filter = params.get('filter') as MonitoringFilter | null;
            if (filter) {
                void this.renderMonitoringTab(filter);
            }
        }
    }

    private async loadSettings(): Promise<void> {
        const settings = await this.settingsService.getSettings();
        this.draftHighlightOpacity = settings.highlightOpacity ?? 0.15;

        const syncIntervalSelect = document.getElementById('syncIntervalSelect') as HTMLSelectElement;
        if (syncIntervalSelect) syncIntervalSelect.value = String(settings.syncIntervalHours ?? 12);

        const baseUrlInput = document.getElementById('baseUrlInput') as HTMLInputElement;
        if (baseUrlInput) baseUrlInput.value = settings.baseUrl || window.location.origin;

        const themeSelect = document.getElementById('themeSelect') as HTMLSelectElement;
        if (themeSelect) themeSelect.value = settings.theme;

        const diagCheckbox = document.getElementById('diagnosticsEnabled') as HTMLInputElement;
        if (diagCheckbox) diagCheckbox.checked = settings.diagnosticsEnabled;

        const aiProviderSelect = document.getElementById('aiProviderSelect') as HTMLSelectElement;
        if (aiProviderSelect) aiProviderSelect.value = settings.aiProvider || 'gigachat';

        const aiApiKeyInput = document.getElementById('aiApiKeyInput') as HTMLInputElement;
        if (aiApiKeyInput) aiApiKeyInput.value = settings.aiApiKey || '';

        const aiBaseUrlInput = document.getElementById('aiBaseUrlInput') as HTMLInputElement;
        if (aiBaseUrlInput) aiBaseUrlInput.value = settings.aiBaseUrl || 'https://giga.chat';

        const aiModelInput = document.getElementById('aiModelInput') as HTMLInputElement;
        if (aiModelInput) aiModelInput.value = settings.aiModel || 'GigaChat-3-Ultra';

        const aiPromptInput = document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement;
        if (aiPromptInput) aiPromptInput.value = settings.aiSystemPrompt || DEFAULT_AI_SYSTEM_PROMPT;

        this.diag.setEnabled(settings.diagnosticsEnabled);
        await this.renderProfileSettings();
    }

    private async renderProfileSettings(preservedChecked?: Set<string>): Promise<void> {
        const container = document.getElementById('profileStatusesContainer');
        if (!container) return;

        if (preservedChecked) {
            this.draftCheckedStatuses = new Set(preservedChecked);
        } else {
            const result = await chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses);
            const saved = result[STORAGE_KEYS.highlightedStatuses] as string[] | undefined;
            this.draftCheckedStatuses = new Set(saved || [...STATUS_ORDER, 'wild', 'unknown']);
        }

        renderStatusProfile(
            container,
            this.draftCustomColors,
            this.draftCheckedStatuses,
            this.draftHighlightOpacity,
            {
                onDraftChange: (nextColors, nextChecked, nextOpacity) => {
                    this.draftCustomColors = nextColors;
                    this.draftCheckedStatuses = nextChecked;
                    this.draftHighlightOpacity = nextOpacity;
                }
            }
        );
    }

    private async saveProfile(): Promise<void> {
        const selectedStatuses = Array.from(
            new Set([...this.draftCheckedStatuses, 'new', 'wild', 'unknown'])
        );

        await chrome.storage.local.set({ [STORAGE_KEYS.highlightedStatuses]: selectedStatuses });
        await this.statusConfigService.saveCustomColors(this.draftCustomColors);
        await this.settingsService.saveSettings({ highlightOpacity: this.draftHighlightOpacity });

        this.draftCustomColors = await this.statusConfigService.getCustomColors();
        this.statusConfig = mergeStatusConfig(this.draftCustomColors);
        this.analyticsChart.setStatusConfig(this.statusConfig);

        await this.renderProfileSettings(new Set(selectedStatuses));

        const featuresContainer = document.getElementById('featuresContainer');
        if (featuresContainer) {
            renderFeatures(featuresContainer, this.statusConfig);
        }

        showOptionsToast('Профиль и цвета статусов сохранены');
    }

    private async resetAllColors(): Promise<void> {
        this.draftCustomColors = {};
        this.draftHighlightOpacity = 0.15;
        await this.renderProfileSettings(this.draftCheckedStatuses);
    }

    private setupSettingsSubTabs(): void {
        const navItems = document.querySelectorAll<HTMLButtonElement>('.settings-nav-item');
        const subpanels = document.querySelectorAll<HTMLElement>('.settings-subpanel');

        navItems.forEach((btn) => {
            btn.addEventListener('click', () => {
                const target = btn.dataset.settingsTab;
                if (!target) return;

                navItems.forEach((item) => item.classList.toggle('is-active', item === btn));
                subpanels.forEach((panel) => {
                    panel.style.display = panel.id === `settings-sub-${target}` ? 'flex' : 'none';
                });

                if (target === 'ai') {
                    this.autoResizePrompt();
                }
            });
        });
    }

    private setupTabs(): void {
        document.querySelectorAll('.options-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                const tabName = (tab as HTMLElement).dataset.tab;
                if (tabName) this.switchTab(tabName);
            });
        });

        document.querySelectorAll('[data-tab-trigger]').forEach((trigger) => {
            trigger.addEventListener('click', () => {
                const tabName = (trigger as HTMLElement).dataset.tabTrigger;
                if (tabName) this.switchTab(tabName);
            });
        });
    }

    private async renderChart(type?: AnalyticsChartType): Promise<void> {
        await this.analyticsChart.render(type);
    }


    private renderFeaturesAndHistory(): void {
        const featuresContainer = document.getElementById('featuresContainer');
        if (featuresContainer) {
            renderFeatures(featuresContainer, this.statusConfig);
        }
        const historyContainer = document.getElementById('historyContainer');
        if (historyContainer) {
            void this.loadChangelog().then((changelog) => {
                if (changelog) {
                    renderHistory(historyContainer, changelog);
                } else {
                    historyContainer.innerHTML = 'Не удалось загрузить историю версий.';
                }
            });
        }
    }

    private async loadChangelog(): Promise<ChangelogData | null> {
        try {
            const url = chrome.runtime.getURL('changelog.json');
            const response = await fetch(url);
            return (await response.json()) as ChangelogData;
        } catch (e) {
            console.error('Ошибка загрузки changelog:', e);
            return null;
        }
    }

    private renderIntegrationTab(): void {
        const container = document.getElementById('integrationContainer');
        if (container) {
            renderIntegration(container);
        }
    }

    private async saveSettings(): Promise<void> {
        const baseUrlInput = document.getElementById('baseUrlInput') as HTMLInputElement;
        const themeSelect = document.getElementById('themeSelect') as HTMLSelectElement;
        const diagCheckbox = document.getElementById('diagnosticsEnabled') as HTMLInputElement;
        const syncIntervalSelect = document.getElementById('syncIntervalSelect') as HTMLSelectElement;

        await this.settingsService.saveSettings({
            baseUrl: baseUrlInput.value.trim(),
            theme: themeSelect.value as Theme,
            diagnosticsEnabled: diagCheckbox.checked,
            syncIntervalHours: Number(syncIntervalSelect?.value ?? 12)
        });

        this.diag.setEnabled(diagCheckbox.checked);
        await applyTheme();
        await this.renderChart();
        await this.renderTableTab();
        this.renderFeaturesAndHistory();
        showOptionsToast('Основные настройки сохранены');
    }

    // ====ACTIONS (Экспорт/Импорт/Очистка)====================
    private async handleExport(): Promise<void> {
        const clients = await this.storage.getAllClients();
        if (clients.length === 0) {
            alert('Нет данных для экспорта');
            return;
        }
        const json = JSON.stringify(clients, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `amo-clients-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 100);
    }

    private async handleImport(e: Event): Promise<void> {
        const input = e.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const imported = JSON.parse(text) as Client[];
            if (!Array.isArray(imported)) {
                alert('Неверный формат файла');
                return;
            }
            await this.storage.saveAllClients(imported);
            await this.renderChart();
            showOptionsToast(`Импортировано: ${imported.length} клиентов`);
        } catch (error) {
            this.diag.error('Import failed', error);
            alert('Ошибка импорта');
        } finally {
            input.value = '';
        }
    }

    private async handleClearAll(): Promise<void> {
        const clients = await this.storage.getAllClients();
        if (clients.length === 0) {
            alert('Хранилище уже пусто');
            return;
        }
        if (
            !confirm(
                `Удалить всех клиентов?\n\nБудет удалено: ${clients.length} записей\n\nЭто действие нельзя отменить!`
            )
        ) {
            return;
        }
        await this.storage.clearAll();
        await this.renderChart();
        showOptionsToast(`Удалено: ${clients.length} клиентов`);
    }

    private async handleClearAiData(): Promise<void> {
        const clients = await this.storage.getAllClients();
        const hasAiData = clients.some((c) => c.aiRecommendedStatus || c.aiScore || c.description);
        if (!hasAiData) {
            alert('В базе нет данных ИИ-анализа для очистки.');
            return;
        }
        if (
            !confirm(
                'Сбросить весь ИИ-анализ (оценки, рекомендации, описания) у всех сделок?\n\nЭто действие нельзя отменить.'
            )
        ) {
            return;
        }
        const clearedCount = await this.storage.clearAiData();
        await this.renderChart();
        showOptionsToast(`ИИ-данные очищены у ${clearedCount} сделок`);
    }

    // ====DIAGNOSTICS==========================================
    private async downloadDiagLog(): Promise<void> {
        const log = await DiagnosticsService.getLog();
        if (log.length === 0) {
            alert('Лог пуст');
            return;
        }
        const text = log
            .map(
                (entry) =>
                    `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}` +
                    (entry.data ? `\n  DATA: ${JSON.stringify(entry.data, null, 2)}` : '')
            )
            .join('\n');
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `amo-priority-manager-log-${new Date().toISOString().split('T')[0]}.txt`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 100);
    }

    private async clearDiagLog(): Promise<void> {
        if (!confirm('Очистить диагностический лог?')) return;
        await DiagnosticsService.clearLog();
        showOptionsToast('Лог очищен');
    }

    private addEventListeners(): void {
        document.getElementById('saveSettingsBtn')?.addEventListener('click', () => void this.saveSettings());
        document.getElementById('saveProfileBtn')?.addEventListener('click', () => {
            void this.saveProfile().then(() => {
                void this.renderChart();
            });
        });
        document.getElementById('resetAllColorsBtn')?.addEventListener('click', () => {
            void this.resetAllColors();
        });
        document.querySelector('[data-tab="analytics"]')?.addEventListener('click', () => {
            void this.renderChart();
        });
        document.querySelectorAll('.chart-btn[data-chart]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const type = (e.currentTarget as HTMLElement).dataset.chart as 'heatmap' | 'funnel' | 'kodeks';
                if (type) void this.renderChart(type);
            });
        });
        document.getElementById('exportBtn')?.addEventListener('click', () => void this.handleExport());
        document.getElementById('importBtn')?.addEventListener('click', () => {
            document.getElementById('importFile')?.click();
        });
        document.getElementById('importFile')?.addEventListener('change', (e) => void this.handleImport(e));
        document.getElementById('clearAllBtn')?.addEventListener('click', () => void this.handleClearAll());
        document.getElementById('clearAiDataBtn')?.addEventListener('click', () => void this.handleClearAiData());
        document.getElementById('downloadDiagLogBtn')?.addEventListener('click', () => {
            void this.downloadDiagLog();
        });
        document.getElementById('clearDiagLogBtn')?.addEventListener('click', () => {
            void this.clearDiagLog();
        });

        document.getElementById('aiProviderSelect')?.addEventListener('change', (e) => {
            const selected = (e.target as HTMLSelectElement).value as AiProviderType;
            const preset = AI_PRESETS[selected];
            if (preset) {
                const urlInput = document.getElementById('aiBaseUrlInput') as HTMLInputElement;
                const modelInput = document.getElementById('aiModelInput') as HTMLInputElement;
                if (urlInput) urlInput.value = preset.baseUrl;
                if (modelInput) modelInput.value = preset.defaultModel;
            }
        });

        document.getElementById('saveAiSettingsBtn')?.addEventListener('click', () => void this.saveAiSettings());
        document.getElementById('testAiConnectionBtn')?.addEventListener('click', () => void this.testAiConnection());

        document.getElementById('aiSystemPromptInput')?.addEventListener('input', () => {
            this.autoResizePrompt();
        });
        document.getElementById('resetAiPromptBtn')?.addEventListener('click', () => {
            const aiPromptInput = document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement;
            if (aiPromptInput) {
                aiPromptInput.value = DEFAULT_AI_SYSTEM_PROMPT;
                this.autoResizePrompt();
            }
        });

        document.getElementById('deleteInactiveBtn')?.addEventListener('click', async () => {
            const clients = await this.storage.getAllClients();
            const inactiveCount = clients.filter((c) => c.isInactive).length;
            if (inactiveCount === 0) {
                alert('Неактивных сделок в базе нет.');
                return;
            }
            if (!confirm(`Удалить ${inactiveCount} неактивных сделок из базы?\n\nЭто действие нельзя отменить.`)) {
                return;
            }
            const deleted = await this.storage.deleteInactiveClients();
            await this.renderChart();
            await this.renderTableTab();
            await this.updateDbMaintenanceStats();
            showOptionsToast(`Удалено неактивных сделок: ${deleted}`);
        });

        document.getElementById('cleanupKodeksBtn')?.addEventListener('click', async () => {
            const clients = await this.storage.getAllClients();
            const removed = await this.kodeksStorage.cleanupStaleInns(clients);
            if (removed === 0) {
                alert('Все сохранённые ИНН в Кодексе относятся к актуальным активным сделкам.');
                return;
            }
            await this.renderMonitoringTab();
            await this.updateDbMaintenanceStats();
            showOptionsToast(`Очищено устаревших записей Кодекса: ${removed}`);
        });
    }

    private async renderTableTab(): Promise<void> {
        const container = document.getElementById('tableContainer');
        if (!container) return;
        await loadTableSettings();
        renderTable(container, this.statusConfig);
    }

    private async saveAiSettings(): Promise<void> {
        const provider = (document.getElementById('aiProviderSelect') as HTMLSelectElement).value as AiProviderType;
        const apiKey = (document.getElementById('aiApiKeyInput') as HTMLInputElement).value.trim();
        const baseUrl = (document.getElementById('aiBaseUrlInput') as HTMLInputElement).value.trim();
        const model = (document.getElementById('aiModelInput') as HTMLInputElement).value.trim();
        const promptVal = (document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement).value.trim();

        await this.settingsService.saveSettings({
            aiProvider: provider,
            aiApiKey: apiKey,
            aiBaseUrl: baseUrl,
            aiModel: model,
            aiSystemPrompt: promptVal || DEFAULT_AI_SYSTEM_PROMPT
        });

        showOptionsToast('Настройки ИИ-ассистента сохранены');
    }

    private async testAiConnection(): Promise<void> {
        const btn = document.getElementById('testAiConnectionBtn') as HTMLButtonElement;
        const provider = (document.getElementById('aiProviderSelect') as HTMLSelectElement).value as AiProviderType;
        const apiKey = (document.getElementById('aiApiKeyInput') as HTMLInputElement).value.trim();
        const baseUrl = (document.getElementById('aiBaseUrlInput') as HTMLInputElement).value.trim();
        const model = (document.getElementById('aiModelInput') as HTMLInputElement).value.trim();

        if (provider === 'mock') {
            showOptionsToast('Тестовый режим Mock активен');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = `${getIcon('loading', 15)} Проверка...`;

        try {
            const response = (await chrome.runtime.sendMessage({
                action: 'aiChatCompletion',
                payload: {
                    baseUrl,
                    apiKey,
                    model,
                    systemPrompt: 'Ты помощник проверки связи.',
                    userPrompt: 'Ответь одним словом: ОК'
                }
            })) as { success: boolean; content?: string; error?: string };

            if (response?.success) {
                alert(`✅ Успешно! Модель ${model} ответила: "${response.content}"`);
            } else {
                alert(`❌ Ошибка подключения: ${response?.error || 'Нет ответа'}`);
            }
        } catch (e) {
            alert(`❌ Ошибка: ${(e as Error).message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = `${getIcon('ai', 15)} Проверить подключение`;
        }
    }

    private autoResizePrompt(): void {
        const el = document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement | null;
        if (!el || el.offsetParent === null) return;
        el.style.height = 'auto';
        el.style.height = `${Math.max(260, el.scrollHeight + 4)}px`;
    }

    private async updateDbMaintenanceStats(): Promise<void> {
        const summaryEl = document.getElementById('dbStatsSummary');
        if (!summaryEl) return;

        const [clients, registry, bytes] = await Promise.all([
            this.storage.getAllClients(),
            this.kodeksStorage.getRegistry(),
            this.storage.getStorageUsageBytes()
        ]);

        const inactiveCount = clients.filter((c) => c.isInactive).length;
        const activeCount = clients.length - inactiveCount;
        const kodeksCount = Object.keys(registry).length;
        const usedKb = (bytes / 1024).toFixed(1);

        summaryEl.innerHTML = `Всего сделок в базе: <strong>${clients.length}</strong> (активных: <strong>${activeCount}</strong>, неактивных: <strong>${inactiveCount}</strong>) · Проверено ИНН в Кодексе: <strong>${kodeksCount}</strong> · Занято памяти: <strong>${usedKb} КБ</strong> из 10 240 КБ`;
    }

}

document.addEventListener('DOMContentLoaded', () => {
    const app = new OptionsApp();
    void app.init();
});