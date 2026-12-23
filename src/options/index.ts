import { DEFAULT_AI_SYSTEM_PROMPT, SettingsService, type AiProviderType, type Theme } from '../shared/settings';
import { STATUS_ORDER } from '../shared/statuses';
import { type CustomStatusColors, mergeStatusConfig, StatusConfigService } from '../shared/status-config.service';
import { applyTheme } from '../shared/utils/theme';
import type { ChangelogData, ClientStatus, StatusConfig } from '../shared/types';
import { renderFeatures } from './components/render-features';
import { renderIntegration } from './components/render-integration';
import { renderHistory } from './components/render-history';
import { renderStatusProfile } from './components/render-status-profile';
import { DiagnosticsService } from '../shared/diagnostics';
import { loadTableSettings, renderTable } from './components/render-table';
import { injectDataIcons } from '../shared/icons';
import { AnalyticsChartRenderer, type AnalyticsChartType } from './components/render-analytics';
import { setupCloudSection } from './components/render-cloud';
import { syncAiProviderFields, autoResizeAiPrompt, setupAiSettingsSection } from './components/render-ai-settings';
import { SystemToolsController } from './components/render-system-tools';
import { showOptionsToast } from './components/toast';
import { STORAGE_KEYS } from '../shared/constants';
import { type MonitoringFilter, renderMonitoring } from './components/render-monitoring';
import { renderAiReports } from './components/render-ai-reports';

class OptionsApp {
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();
    private diag = new DiagnosticsService('options');

    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();
    private analyticsChart = new AnalyticsChartRenderer(this.statusConfig);
    private systemTools = new SystemToolsController(this.diag, {
        onDataChanged: async () => {
            await this.renderChart();
            await this.renderTableTab();
        },
        onKodeksChanged: async () => {
            await this.renderMonitoringTab();
        }
    });

    private draftCustomColors: CustomStatusColors = {};
    private draftCheckedStatuses: Set<string> = new Set([...STATUS_ORDER, 'wild', 'unknown']);
    private draftHighlightOpacity = 0.15;
    private draftStatusesEnabled = true;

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
        await this.renderAiReportsTab();
        this.checkHash();
        this.addEventListeners();
        setupAiSettingsSection(this.settingsService);
        this.systemTools.setup();

        await this.renderChart('heatmap');
        await this.renderTableTab();
        await this.systemTools.updateStats();
        this.renderFeaturesAndHistory();
        this.renderIntegrationTab();
        await setupCloudSection(this.diag, {
            onDataRestored: async () => {
                await this.renderChart();
                await this.renderTableTab();
                await this.systemTools.updateStats();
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

        if (tabName === 'reports') {
            void this.renderAiReportsTab();
        }

        document.querySelectorAll('.options-tab').forEach((t) => {
            const isTarget = (t as HTMLElement).dataset.tab === tabName;
            t.classList.toggle('options-tab--active', isTarget);
        });

        document.querySelectorAll('.options-panel').forEach((panel) => {
            (panel as HTMLElement).style.display = panel.id === `tab-${tabName}` ? 'block' : 'none';
        });

        if (tabName === 'settings') {
            autoResizeAiPrompt();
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
        this.draftStatusesEnabled = settings.statusesEnabled;

        const syncIntervalSelect = document.getElementById('syncIntervalSelect') as HTMLSelectElement;
        if (syncIntervalSelect) {
            const intervalHours = settings.syncIntervalHours ?? 12;
            syncIntervalSelect.value = String(intervalHours);
            void this.renderSyncHint(syncIntervalSelect, intervalHours);
        }

        const baseUrlInput = document.getElementById('baseUrlInput') as HTMLInputElement;
        if (baseUrlInput) baseUrlInput.value = settings.baseUrl || window.location.origin;

        const themeSelect = document.getElementById('themeSelect') as HTMLSelectElement;
        if (themeSelect) themeSelect.value = settings.theme;

        const diagCheckbox = document.getElementById('diagnosticsEnabled') as HTMLInputElement;
        if (diagCheckbox) diagCheckbox.checked = settings.diagnosticsEnabled;

        const aiProviderSelect = document.getElementById('aiProviderSelect') as HTMLSelectElement;
        if (aiProviderSelect) {
            aiProviderSelect.value = settings.aiProvider || 'gigachat';
            syncAiProviderFields(aiProviderSelect.value as AiProviderType);
        }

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
            this.draftStatusesEnabled,
            {
                onDraftChange: (nextColors, nextChecked, nextOpacity, nextStatusesEnabled) => {
                    this.draftCustomColors = nextColors;
                    this.draftCheckedStatuses = nextChecked;
                    this.draftHighlightOpacity = nextOpacity;
                    this.draftStatusesEnabled = nextStatusesEnabled;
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
        await this.settingsService.saveSettings({
            highlightOpacity: this.draftHighlightOpacity,
            statusesEnabled: this.draftStatusesEnabled
        });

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
                    autoResizeAiPrompt();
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
        const intervalHours = Number(syncIntervalSelect?.value ?? 12);

        await this.settingsService.saveSettings({
            baseUrl: baseUrlInput.value.trim(),
            theme: themeSelect.value as Theme,
            diagnosticsEnabled: diagCheckbox.checked,
            syncIntervalHours: intervalHours
        });

        if (syncIntervalSelect) {
            void this.renderSyncHint(syncIntervalSelect, intervalHours);
        }

        this.diag.setEnabled(diagCheckbox.checked);
        await applyTheme();
        await this.renderChart();
        await this.renderTableTab();
        this.renderFeaturesAndHistory();
        showOptionsToast('Основные настройки сохранены');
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
                const type = (e.currentTarget as HTMLElement).dataset.chart as AnalyticsChartType | undefined;
                if (type) void this.renderChart(type);
            });
        });
    }

    private async renderTableTab(): Promise<void> {
        const container = document.getElementById('tableContainer');
        if (!container) return;
        await loadTableSettings();
        renderTable(container, this.statusConfig);
    }

    private async renderSyncHint(selectEl: HTMLSelectElement, intervalHours: number): Promise<void> {
        const res = await chrome.storage.local.get(STORAGE_KEYS.lastApiSyncAt);
        const lastSync = res[STORAGE_KEYS.lastApiSyncAt] as number | undefined;

        let hintEl = document.getElementById('amoSyncStatusHint');
        if (!hintEl) {
            hintEl = document.createElement('div');
            hintEl.id = 'amoSyncStatusHint';
            hintEl.style.cssText = 'margin-top: 6px; font-size: 12px; color: var(--text-muted, #64748b);';
            selectEl.insertAdjacentElement('afterend', hintEl);
        }

        if (!lastSync) {
            hintEl.textContent = 'Синхронизация ещё не выполнялась';
            return;
        }

        const lastStr = new Date(lastSync).toLocaleString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });

        if (intervalHours <= 0) {
            hintEl.textContent = `Последняя: ${lastStr} · автосинхронизация отключена`;
            return;
        }

        const nextMs = lastSync + intervalHours * 60 * 60 * 1000;
        const nextStr =
            Date.now() >= nextMs
                ? 'при следующем открытии amoCRM'
                : `после ${new Date(nextMs).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;

        hintEl.textContent = `Последняя: ${lastStr} · следующая ${nextStr}`;
    }

    private async renderAiReportsTab(): Promise<void> {
        const container = document.getElementById('aiReportsContainer');
        if (container) {
            await renderAiReports(container);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const app = new OptionsApp();
    void app.init();
});
