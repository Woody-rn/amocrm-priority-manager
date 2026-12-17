import { Chart } from 'chart.js/auto';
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
import { YandexDiskStorage } from '../shared/cloud/YandexDiskStorage';
import { DiagnosticsService } from '../shared/diagnostics';
import { applyTableFilters, loadTableSettings, renderTable } from './components/render-table';
import { getIcon, getStatusIconBox, injectDataIcons } from '../shared/icons';
import { hexToRgba } from '../shared/utils/color-math';
import { STORAGE_KEYS } from '../shared/constants';
import { type MonitoringFilter, renderMonitoring } from './components/render-monitoring';
import { KodeksStorageService } from '../shared/kodeks-storage.service';

class OptionsApp {
    private storage = new StorageService();
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();
    private cloudStorage = new YandexDiskStorage();
    private chart: Chart<'bar', number[], string> | null = null;
    private currentChartType: 'heatmap' | 'funnel' | 'kodeks' = 'heatmap';
    private diag = new DiagnosticsService('options');
    private kodeksStorage = new KodeksStorageService();

    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();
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
        await this.setupCloud();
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

        await this.renderProfileSettings(new Set(selectedStatuses));

        const featuresContainer = document.getElementById('featuresContainer');
        if (featuresContainer) {
            renderFeatures(featuresContainer, this.statusConfig);
        }

        alert('Профиль, цвета статусов и интенсивность заливки сохранены!');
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

    private async renderChart(
        type: 'heatmap' | 'funnel' | 'kodeks' = this.currentChartType
    ): Promise<void> {
        this.currentChartType = type;

        document.querySelectorAll('.chart-btn[data-chart]').forEach((btn) => {
            btn.classList.toggle('active', (btn as HTMLElement).dataset.chart === type);
        });

        const container = document.getElementById('statsChartContainer');
        if (!container) return;

        const profileRes = await chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses);
        const allowedStatuses =
            (profileRes[STORAGE_KEYS.highlightedStatuses] as string[]) || [...STATUS_ORDER, 'wild', 'unknown'];

        const allClients = await this.storage.getAllClients();
        const clients = allClients.filter((c) => !c.isInactive);

        const isDark = document.body.classList.contains('theme-dark');
        const tickColor = isDark ? '#d4d4d8' : '#555555';
        const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';

        if (clients.length === 0) {
            container.style.height = '240px';
            container.innerHTML = `<p style="text-align: center; color: ${tickColor}; padding-top: 90px;">Нет данных для отображения</p>`;
            if (this.chart) {
                this.chart.destroy();
                this.chart = null;
            }
            return;
        }

        if (type === 'heatmap') {
            if (this.chart) {
                this.chart.destroy();
                this.chart = null;
            }
            container.style.height = 'auto';

            const activeStatuses = STATUS_ORDER.filter(
                (st) => allowedStatuses.includes(st) && clients.some((c) => c.status === st)
            );

            const matrix = new Map<ClientStatus, Map<string, number>>();
            const rowTotals = new Map<ClientStatus, number>();
            const colTotals = new Map<string, number>();

            clients.forEach((c) => {
                if (!allowedStatuses.includes(c.status)) return;
                const funnel = (c.directionAndFunnel || 'Не указана').split(':')[0].trim();

                if (!matrix.has(c.status)) matrix.set(c.status, new Map());
                const row = matrix.get(c.status)!;
                row.set(funnel, (row.get(funnel) || 0) + 1);

                rowTotals.set(c.status, (rowTotals.get(c.status) || 0) + 1);
                colTotals.set(funnel, (colTotals.get(funnel) || 0) + 1);
            });

            const sortedFunnels = Array.from(colTotals.entries())
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
                .map(([name]) => name);

            let maxVal = 1;
            matrix.forEach((row) => {
                row.forEach((val) => {
                    if (val > maxVal) maxVal = val;
                });
            });

            const maxRowTotal = Math.max(
                1,
                ...activeStatuses.map((st) => rowTotals.get(st) || 0)
            );

            const headerCells = sortedFunnels
                .map((funnel) => `<th>${this.escapeAttr(funnel)}</th>`)
                .join('');

            const bodyRows = activeStatuses
                .map((st) => {
                    const cfg = this.statusConfig[st];
                    const row = matrix.get(st) || new Map<string, number>();
                    const cells = sortedFunnels
                        .map((funnel) => {
                            const count = row.get(funnel) || 0;
                            if (count === 0) {
                                return `<td class="heatmap-cell heatmap-cell--zero">0</td>`;
                            }
                            const alpha = (0.14 + (count / maxVal) * 0.62).toFixed(2);
                            const bg = hexToRgba(cfg.color, Number(alpha));
                            return `<td class="heatmap-cell heatmap-cell--clickable" data-hm-funnel="${this.escapeAttr(funnel)}" data-hm-status="${st}" style="background-color: ${bg};" title="${cfg.label} → ${funnel}: ${count} (нажмите для фильтрации таблицы)">${count}</td>`;
                        })
                        .join('');

                    const totalCount = rowTotals.get(st) || 0;
                    const barPct = Math.round((totalCount / maxRowTotal) * 100);
                    const barBg = hexToRgba(cfg.color, 0.34);

                    const statusCell = `<div class="heatmap-row-status" title="${cfg.fullLabel}">${getStatusIconBox(cfg, 18, 11)}<span>${cfg.label}</span></div>`;
                    return `<tr><td>${statusCell}</td>${cells}<td class="heatmap-total-col heatmap-total-col--bar"><div class="heatmap-databar" style="width: calc(${barPct}% - 8px); background-color: ${barBg};"></div><span class="heatmap-total-val">${totalCount}</span></td></tr>`;
                })
                .join('');

            const footerCells = sortedFunnels
                .map((funnel) => `<td>${colTotals.get(funnel) || 0}</td>`)
                .join('');

            container.innerHTML = `
                <div class="heatmap-wrapper">
                    <table class="heatmap-table">
                        <thead>
                            <tr>
                                <th>Статус</th>
                                ${headerCells}
                                <th class="heatmap-total-col">Всего</th>
                            </tr>
                        </thead>
                        <tbody>${bodyRows}</tbody>
                        <tfoot>
                            <tr class="heatmap-total-row">
                                <td>Итого</td>
                                ${footerCells}
                                <td>${clients.length}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;

            container.querySelectorAll<HTMLElement>('.heatmap-cell--clickable').forEach((cell) => {
                cell.addEventListener('click', () => {
                    const f = cell.dataset.hmFunnel || '';
                    const s = cell.dataset.hmStatus || '';
                    applyTableFilters(f, s);
                    document.getElementById('tableCard')?.scrollIntoView({ behavior: 'smooth' });
                });
            });
            return;
        }
        if (type === 'kodeks') {
            if (this.chart) {
                this.chart.destroy();
                this.chart = null;
            }
            container.style.height = 'auto';

            const registry = await this.kodeksStorage.getRegistry();

            type KodeksMatrixState =
                | 'free'
                | 'stop_list'
                | 'assigned_other'
                | 'assigned_us'
                | 'not_found'
                | 'unchecked';

            const stateDefs: Array<{ key: KodeksMatrixState; label: string; color: string }> = [
                { key: 'free', label: '✅ Свободны', color: '#16a34a' },
                { key: 'stop_list', label: '⏳ В стоп-листе', color: '#d97706' },
                { key: 'assigned_other', label: '🔒 Заняты конкурентами', color: '#dc2626' },
                { key: 'assigned_us', label: '🛡️ Наши закреплённые', color: '#2563eb' },
                { key: 'not_found', label: 'Не найдены', color: '#9ca3af' },
                { key: 'unchecked', label: 'Не проверены', color: '#6b7280' }
            ];

            const matrix = new Map<KodeksMatrixState, Map<string, number>>();
            const rowTotals = new Map<KodeksMatrixState, number>();
            const colTotals = new Map<string, number>();
            let totalWithInn = 0;

            clients.forEach((c) => {
                if (!allowedStatuses.includes(c.status)) return;
                const inn = c.originalCompanyINN?.trim();
                if (!inn || !/^\d{10,12}$/.test(inn)) return;

                const funnel = (c.directionAndFunnel || 'Не указана').split(':')[0].trim();
                const rec = registry[inn];
                const state: KodeksMatrixState = !rec ? 'unchecked' : rec.state;

                if (!matrix.has(state)) matrix.set(state, new Map());
                const row = matrix.get(state)!;
                row.set(funnel, (row.get(funnel) || 0) + 1);

                rowTotals.set(state, (rowTotals.get(state) || 0) + 1);
                colTotals.set(funnel, (colTotals.get(funnel) || 0) + 1);
                totalWithInn += 1;
            });

            if (totalWithInn === 0) {
                container.style.height = '240px';
                container.innerHTML = `<p style="text-align: center; color: ${tickColor}; padding-top: 90px;">Нет сделок с ИНН для отображения</p>`;
                return;
            }

            const sortedFunnels = Array.from(colTotals.entries())
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
                .map(([name]) => name);

            let maxVal = 1;
            matrix.forEach((row) => {
                row.forEach((val) => {
                    if (val > maxVal) maxVal = val;
                });
            });

            const activeStateDefs = stateDefs.filter((s) => (rowTotals.get(s.key) || 0) > 0);
            const maxKodeksTotal = Math.max(
                1,
                ...activeStateDefs.map((st) => rowTotals.get(st.key) || 0)
            );

            const headerCells = sortedFunnels
                .map((funnel) => `<th>${this.escapeAttr(funnel)}</th>`)
                .join('');

            const bodyRows = activeStateDefs
                .map((st) => {
                    const row = matrix.get(st.key) || new Map<string, number>();
                    const cells = sortedFunnels
                        .map((funnel) => {
                            const count = row.get(funnel) || 0;
                            if (count === 0) {
                                return `<td class="heatmap-cell heatmap-cell--zero">0</td>`;
                            }
                            const alpha = (0.14 + (count / maxVal) * 0.62).toFixed(2);
                            const bg = hexToRgba(st.color, Number(alpha));
                            return `<td class="heatmap-cell heatmap-cell--clickable" data-khm-funnel="${this.escapeAttr(funnel)}" style="background-color: ${bg};" title="${st.label} → ${funnel}: ${count} сделок (нажмите для фильтрации таблицы по воронке)">${count}</td>`;
                        })
                        .join('');

                    const totalCount = rowTotals.get(st.key) || 0;
                    const barPct = Math.round((totalCount / maxKodeksTotal) * 100);
                    const barBg = hexToRgba(st.color, 0.32);

                    return `<tr><td><strong>${st.label}</strong></td>${cells}<td class="heatmap-total-col heatmap-total-col--bar"><div class="heatmap-databar" style="width: calc(${barPct}% - 8px); background-color: ${barBg};"></div><span class="heatmap-total-val">${totalCount}</span></td></tr>`;
                })
                .join('');

            const footerCells = sortedFunnels
                .map((funnel) => `<td>${colTotals.get(funnel) || 0}</td>`)
                .join('');

            container.innerHTML = `
                <div class="heatmap-wrapper">
                    <table class="heatmap-table">
                        <thead>
                            <tr>
                                <th>Статус Кодекс (сделки с ИНН)</th>
                                ${headerCells}
                                <th class="heatmap-total-col">Всего</th>
                            </tr>
                        </thead>
                        <tbody>${bodyRows}</tbody>
                        <tfoot>
                            <tr class="heatmap-total-row">
                                <td>Итого с ИНН</td>
                                ${footerCells}
                                <td>${totalWithInn}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;

            container.querySelectorAll<HTMLElement>('.heatmap-cell--clickable').forEach((cell) => {
                cell.addEventListener('click', () => {
                    const f = cell.dataset.khmFunnel || '';
                    applyTableFilters(f, '');
                    document.getElementById('tableCard')?.scrollIntoView({ behavior: 'smooth' });
                });
            });
            return;
        }

        container.innerHTML = '<canvas id="statsChart"></canvas>';
        const canvas = document.getElementById('statsChart') as HTMLCanvasElement;

        if (this.chart) this.chart.destroy();

        const labels: string[] = [];
        const data: number[] = [];
        const colors: string[] = [];

        if (type === 'funnel') {
            const funnelStageCounts: Record<string, number> = {};
            clients.forEach((c) => {
                if (!allowedStatuses.includes(c.status)) return;

                const fullLabel = (c.directionAndFunnel || 'Не указана').trim();
                funnelStageCounts[fullLabel] = (funnelStageCounts[fullLabel] || 0) + 1;
            });

            const sortedEntries = Object.entries(funnelStageCounts).sort(
                (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru')
            );

            const palette = ['#2196f3', '#10b981', '#8b5cf6', '#f59e0b', '#06b6d4', '#ec4899', '#6366f1'];
            const funnelColorMap = new Map<string, string>();

            sortedEntries.forEach(([fullLabel, count]) => {
                const lastColon = fullLabel.lastIndexOf(':');
                const funnelName = lastColon !== -1 ? fullLabel.slice(0, lastColon).trim() : fullLabel;

                if (!funnelColorMap.has(funnelName)) {
                    funnelColorMap.set(funnelName, palette[funnelColorMap.size % palette.length]);
                }

                labels.push(fullLabel);
                data.push(count);
                colors.push(funnelColorMap.get(funnelName)!);
            });
        }

        if (data.length === 0) {
            container.style.height = '240px';
            container.innerHTML = `<p style="text-align: center; color: ${tickColor}; padding-top: 90px;">Нет данных для этого графика</p>`;
            return;
        }

        const dynamicHeight = Math.max(200, labels.length * 25 + 45);
        container.style.height = `${dynamicHeight}px`;

        this.chart = new Chart<'bar', number[], string>(canvas, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Количество сделок',
                        data: data,
                        backgroundColor: colors,
                        borderColor: colors,
                        borderWidth: 1,
                        borderRadius: 6
                    }
                ]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: {
                        beginAtZero: true,
                        grid: { color: gridColor },
                        ticks: {
                            color: tickColor,
                            precision: 0,
                            stepSize: 50
                        }
                    },
                    y: {
                        grid: { display: false },
                        ticks: {
                            color: tickColor,
                            autoSkip: false
                        }
                    }
                }
            }
        });
    }

    private escapeAttr(s: string): string {
        return s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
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
    }

    // ====CLOUD SYNC (YANDEX.DISK)============================
    private async setupCloud(): Promise<void> {
        const connectBtn = document.getElementById('cloudConnectBtn') as HTMLButtonElement;
        const uploadBtn = document.getElementById('cloudUploadBtn') as HTMLButtonElement;
        const openCloudBtn = document.getElementById('cloudOpenBtn') as HTMLAnchorElement;
        if (openCloudBtn) {
            openCloudBtn.href = this.cloudStorage.getBackupFolderUrl();
        }

        const disconnectBtn = document.getElementById('cloudDisconnectBtn') as HTMLButtonElement;
        const statusEl = document.getElementById('cloudStatus');
        const backupsEl = document.getElementById('cloudBackups');
        if (!connectBtn || !uploadBtn || !statusEl || !backupsEl) return;

        const renderBackups = async () => {
            try {
                backupsEl.innerHTML = `<div class="cloud-loading">${getIcon('loading', 14)} Загрузка списка...</div>`;
                const files = await this.cloudStorage.listBackups();
                if (files.length === 0) {
                    backupsEl.innerHTML =
                        'Бэкапов пока нет. Нажмите «Сохранить в облако», чтобы создать первый.';
                    return;
                }
                backupsEl.innerHTML = files
                    .map(
                        (f) => `<div class="cloud-backup-item">
                            <span class="cloud-backup-name">${f.name}</span>
                            <span class="cloud-backup-date">${new Date(f.modified).toLocaleString('ru-RU')}</span>
                            <button data-path="${f.path}" class="btn-small restore-btn">${getIcon('download', 13)} Восстановить</button>
                            <button data-path="${f.path}" class="btn-small delete-btn" title="Удалить бэкап">${getIcon('trash', 13)}</button>
                        </div>`
                    )
                    .join('');
                backupsEl.querySelectorAll('.restore-btn').forEach((btn) => {
                    btn.addEventListener('click', async (e) => {
                        const target = (e.target as HTMLElement).closest('button');
                        const path = target?.dataset.path;
                        if (path) await this.restoreBackup(path);
                    });
                });
                backupsEl.querySelectorAll('.delete-btn').forEach((btn) => {
                    btn.addEventListener('click', async (e) => {
                        const target = (e.target as HTMLElement).closest('button');
                        const path = target?.dataset.path;
                        if (path && confirm('Удалить этот бэкап?')) {
                            try {
                                await this.cloudStorage.delete(path);
                                await renderBackups();
                            } catch (err) {
                                alert('Ошибка удаления: ' + (err as Error).message);
                            }
                        }
                    });
                });
            } catch (e) {
                this.diag.error('Cloud render backups failed', e);
                backupsEl.innerHTML = `<div class="cloud-error">${getIcon('warning', 14)} Ошибка загрузки списка бэкапов. Проверьте подключение.</div>`;
            }
        };

        const updateUI = async () => {
            const connected = await this.cloudStorage.isConnected();
            if (connected) {
                statusEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${getIcon('checkCircle', 15)} Подключено</span>`;
                statusEl.style.color = 'var(--success-color, #4caf50)';
                uploadBtn.disabled = false;
                connectBtn.classList.add('is-hidden');
                if (openCloudBtn) openCloudBtn.classList.remove('is-hidden');
                if (disconnectBtn) disconnectBtn.classList.remove('is-hidden');
            } else {
                statusEl.textContent = '⚪ Не подключено';
                statusEl.style.color = 'var(--text-muted, #666)';
                uploadBtn.disabled = true;
                connectBtn.classList.remove('is-hidden');
                if (openCloudBtn) openCloudBtn.classList.add('is-hidden');
                if (disconnectBtn) disconnectBtn.classList.add('is-hidden');
                backupsEl.innerHTML =
                    'Подключитесь к Яндекс.Диску, чтобы увидеть бэкапы.';
                return;
            }
            await renderBackups();
        };

        connectBtn.addEventListener('click', async () => {
            try {
                statusEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${getIcon('loading', 14)} Подключение...</span>`;
                await this.cloudStorage.connect();
                await updateUI();
            } catch (e) {
                this.diag.error('Cloud connect failed', e);
                statusEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${getIcon('warning', 14)} Ошибка авторизации</span>`;
                statusEl.style.color = 'var(--danger-color, #f44336)';
                backupsEl.innerHTML = `<div class="cloud-error">${getIcon('warning', 14)} Не удалось авторизоваться. Проверьте настройки приложения в Яндекс OAuth.</div>`;
            }
        });

        if (disconnectBtn) {
            disconnectBtn.addEventListener('click', async () => {
                if (!confirm('Отключить синхронизацию с Яндекс.Диском?')) return;
                await this.cloudStorage.disconnect();
                await updateUI();
            });
        }

        uploadBtn.addEventListener('click', async () => {
            try {
                uploadBtn.disabled = true;
                uploadBtn.innerHTML = `${getIcon('loading', 14)} Сохранение...`;
                const clients = await this.storage.getAllClients();
                const json = JSON.stringify(clients, null, 2);
                const now = new Date();
                const datePart = now.toISOString().split('T')[0];
                const timePart = now.toTimeString().split(' ')[0].replace(/:/g, '-');
                const filename = `amo-clients-${datePart}_${timePart}.json`;
                await this.cloudStorage.upload(json, filename);
                await renderBackups();
                alert('Бэкап сохранен в Яндекс.Диск!');
            } catch (e) {
                this.diag.error('Cloud upload failed', e);
                alert('Ошибка сохранения: ' + (e as Error).message);
            } finally {
                uploadBtn.disabled = false;
                uploadBtn.innerHTML = `${getIcon('save', 14)} Сохранить в облако`;
            }
        });

        await updateUI();
    }

    private async restoreBackup(path: string): Promise<void> {
        if (!confirm('Восстановить базу из этого бэкапа? Текущие данные будут перезаписаны!')) return;
        try {
            const data = await this.cloudStorage.download(path);
            if (!data) throw new Error('Пустой файл');
            const imported = JSON.parse(data) as Client[];
            if (!Array.isArray(imported)) {
                alert('Неверный формат файла бэкапа');
                return;
            }
            await this.storage.saveAllClients(imported);
            await this.renderChart();
            alert(`База восстановлена! Записей: ${imported.length}`);
        } catch (e) {
            this.diag.error('Cloud restore failed', e);
            alert('Ошибка восстановления: ' + (e as Error).message);
        }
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
            alert(`Импортировано: ${imported.length} клиентов`);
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
        alert(`Удалено: ${clients.length} клиентов`);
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
        alert(`ИИ-данные очищены у ${clearedCount} сделок.`);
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
        alert('Лог очищен');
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
            alert(`Удалено неактивных сделок: ${deleted}`);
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
            alert(`Очищено устаревших записей Кодекса: ${removed}`);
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

        alert('Настройки ИИ-ассистента сохранены!');
    }

    private async testAiConnection(): Promise<void> {
        const btn = document.getElementById('testAiConnectionBtn') as HTMLButtonElement;
        const provider = (document.getElementById('aiProviderSelect') as HTMLSelectElement).value as AiProviderType;
        const apiKey = (document.getElementById('aiApiKeyInput') as HTMLInputElement).value.trim();
        const baseUrl = (document.getElementById('aiBaseUrlInput') as HTMLInputElement).value.trim();
        const model = (document.getElementById('aiModelInput') as HTMLInputElement).value.trim();

        if (provider === 'mock') {
            alert('Выбран тестовый режим Mock — соединение работает локально.');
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