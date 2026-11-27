import { Chart } from 'chart.js/auto';
import { StorageService } from '../shared/storage';
import { SettingsService, type Theme } from '../shared/settings';
import { STATUS_CONFIG, STATUS_ORDER } from '../shared/statuses';
import {
    StatusConfigService,
    mergeStatusConfig,
    type CustomStatusColors
} from '../shared/status-config.service';
import { applyTheme } from '../shared/utils/theme';
import type { ChangelogData, Client, ClientStatus, StatusConfig } from '../shared/types';
import { renderFeatures } from './components/render-features';
import { renderIntegration } from './components/render-integration';
import { renderHistory } from './components/render-history';
import { YandexDiskStorage } from '../shared/cloud/YandexDiskStorage';
import { DiagnosticsService } from '../shared/diagnostics';
import { loadTableSettings, renderTable } from './components/render-table';
import { STORAGE_KEYS } from '../shared/constants';
import { getIcon, getStatusIconBox, injectDataIcons } from '../shared/icons';

class OptionsApp {
    private storage = new StorageService();
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();
    private cloudStorage = new YandexDiskStorage();
    private chart: Chart<'bar', number[], string> | null = null;
    private currentChartType: 'status' | 'funnel' = 'status';
    private diag = new DiagnosticsService('options');

    private statusConfig: Record<ClientStatus, StatusConfig> = mergeStatusConfig();
    private draftCustomColors: CustomStatusColors = {};

    async init(): Promise<void> {
        this.diag.log('Options init started');
        injectDataIcons();
        await applyTheme();
        this.renderVersion();

        this.draftCustomColors = await this.statusConfigService.getCustomColors();
        this.statusConfig = mergeStatusConfig(this.draftCustomColors);

        await this.loadSettings();
        this.setupTabs();
        this.checkHash();
        this.addEventListeners();
        await this.renderChart('status');
        await this.renderTableTab();
        this.renderFeaturesAndHistory();
        this.renderIntegrationTab();
        await this.setupCloud();
        this.diag.log('Options init complete');
    }

    private renderVersion(): void {
        const version = chrome.runtime.getManifest().version;
        const el = document.getElementById('appVersion');
        if (el) el.textContent = `v${version}`;
    }

    private checkHash(): void {
        const hash = window.location.hash.replace('#', '');
        if (hash) {
            const tab = document.querySelector(`[data-tab="${hash}"]`);
            if (tab) (tab as HTMLElement).click();
        }
    }

    private async loadSettings(): Promise<void> {
        const settings = await this.settingsService.getSettings();

        const baseUrlInput = document.getElementById('baseUrlInput') as HTMLInputElement;
        if (baseUrlInput) baseUrlInput.value = settings.baseUrl || window.location.origin;

        const themeSelect = document.getElementById('themeSelect') as HTMLSelectElement;
        if (themeSelect) themeSelect.value = settings.theme;

        const diagCheckbox = document.getElementById('diagnosticsEnabled') as HTMLInputElement;
        if (diagCheckbox) diagCheckbox.checked = settings.diagnosticsEnabled;

        this.diag.setEnabled(settings.diagnosticsEnabled);

        await this.renderProfileSettings();
    }

    private async renderProfileSettings(preservedChecked?: Set<string>): Promise<void> {
        const container = document.getElementById('profileStatusesContainer');
        if (!container) return;

        let activeStatuses: string[];
        if (preservedChecked) {
            activeStatuses = Array.from(preservedChecked);
        } else {
            const result = await chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses);
            const saved = result[STORAGE_KEYS.highlightedStatuses] as string[] | undefined;
            activeStatuses = saved || [...STATUS_ORDER, 'wild', 'unknown'];
        }

        container.innerHTML = '';

        const allStatuses = [...STATUS_ORDER, 'wild', 'unknown'] as ClientStatus[];
        const forcedStatuses: ClientStatus[] = ['new', 'wild', 'unknown'];

        allStatuses.forEach((status) => {
            const baseConfig = STATUS_CONFIG[status];
            const defaultColor = baseConfig.color.toLowerCase();
            const currentColor = (this.draftCustomColors[status] || defaultColor).toLowerCase();
            const isModified = currentColor !== defaultColor;

            const isForced = forcedStatuses.includes(status);
            const isChecked = isForced ? true : activeStatuses.includes(status);

            const row = document.createElement('div');
            row.className = 'profile-status-row';

            const left = document.createElement('div');
            left.className = 'profile-status-left';

            const label = document.createElement('label');
            label.className = 'checkbox-label';
            label.style.fontSize = '13px';
            label.style.opacity = isForced ? '0.6' : '1';
            label.style.cursor = isForced ? 'not-allowed' : 'pointer';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.value = status;
            checkbox.checked = isChecked;
            checkbox.disabled = isForced;

            const iconWrapper = document.createElement('span');
            iconWrapper.style.display = 'inline-flex';
            iconWrapper.innerHTML = getStatusIconBox(
                { icon: baseConfig.icon, color: currentColor },
                { boxSize: 22, iconSize: 13 }
            );

            const textSpan = document.createElement('span');
            textSpan.textContent = baseConfig.label;

            label.appendChild(checkbox);
            label.appendChild(iconWrapper);
            label.appendChild(textSpan);
            left.appendChild(label);

            const actions = document.createElement('div');
            actions.className = 'profile-status-actions';

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'profile-status-color-input';
            colorInput.value = currentColor;
            colorInput.title = `Цвет статуса «${baseConfig.label}»`;

            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = `profile-status-reset-btn${isModified ? '' : ' is-invisible'}`;
            resetBtn.title = 'Сбросить цвет по умолчанию';
            resetBtn.innerHTML = getIcon('reset', 13);

            const syncPreview = (hex: string) => {
                const normalized = hex.toLowerCase();
                iconWrapper.innerHTML = getStatusIconBox(
                    { icon: baseConfig.icon, color: normalized },
                    { boxSize: 22, iconSize: 13 }
                );
                if (normalized === defaultColor) {
                    delete this.draftCustomColors[status];
                    resetBtn.classList.add('is-invisible');
                } else {
                    this.draftCustomColors[status] = normalized;
                    resetBtn.classList.remove('is-invisible');
                }
            };

            colorInput.addEventListener('input', () => {
                syncPreview(colorInput.value);
            });

            resetBtn.addEventListener('click', () => {
                colorInput.value = defaultColor;
                syncPreview(defaultColor);
            });

            actions.appendChild(colorInput);
            actions.appendChild(resetBtn);

            row.appendChild(left);
            row.appendChild(actions);
            container.appendChild(row);
        });
    }

    private getCheckedStatusesFromDom(): string[] {
        const container = document.getElementById('profileStatusesContainer');
        if (!container) return [...STATUS_ORDER, 'wild', 'unknown'];

        const checkboxes = container.querySelectorAll('input[type="checkbox"]');
        const selectedStatuses: string[] = [];

        checkboxes.forEach((cb) => {
            if ((cb as HTMLInputElement).checked) {
                selectedStatuses.push((cb as HTMLInputElement).value);
            }
        });

        if (!selectedStatuses.includes('new')) selectedStatuses.push('new');
        if (!selectedStatuses.includes('wild')) selectedStatuses.push('wild');
        if (!selectedStatuses.includes('unknown')) selectedStatuses.push('unknown');

        return selectedStatuses;
    }

    private async saveProfile(): Promise<void> {
        const selectedStatuses = this.getCheckedStatusesFromDom();

        await chrome.storage.local.set({ [STORAGE_KEYS.highlightedStatuses]: selectedStatuses });
        await this.statusConfigService.saveCustomColors(this.draftCustomColors);

        this.draftCustomColors = await this.statusConfigService.getCustomColors();
        this.statusConfig = mergeStatusConfig(this.draftCustomColors);

        await this.renderProfileSettings(new Set(selectedStatuses));

        const featuresContainer = document.getElementById('featuresContainer');
        if (featuresContainer) {
            renderFeatures(featuresContainer, this.statusConfig);
        }

        alert('Профиль и цвета статусов сохранены!');
    }

    private async resetAllColors(): Promise<void> {
        const currentChecked = new Set(this.getCheckedStatusesFromDom());
        this.draftCustomColors = {};
        await this.renderProfileSettings(currentChecked);
    }

    private setupTabs(): void {
        const tabs = document.querySelectorAll('.options-tab');
        const panels = document.querySelectorAll('.options-panel');

        tabs.forEach((tab) => {
            tab.addEventListener('click', () => {
                const tabName = (tab as HTMLElement).dataset.tab;
                if (!tabName) return;

                tabs.forEach((t) => t.classList.remove('options-tab--active'));
                tab.classList.add('options-tab--active');

                panels.forEach((panel) => {
                    if (panel.id === `tab-${tabName}`) {
                        (panel as HTMLElement).style.display = 'block';
                    } else {
                        (panel as HTMLElement).style.display = 'none';
                    }
                });
            });
        });
    }

    private async renderChart(type: 'status' | 'funnel' = this.currentChartType): Promise<void> {
        this.currentChartType = type;

        document.querySelectorAll('.chart-btn').forEach((btn) => {
            btn.classList.toggle('active', (btn as HTMLElement).dataset.chart === type);
        });

        const container = document.getElementById('statsChartContainer');
        if (!container) return;

        const profileRes = await chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses);
        const allowedStatuses =
            (profileRes[STORAGE_KEYS.highlightedStatuses] as string[]) || [...STATUS_ORDER, 'wild', 'unknown'];

        const clients = await this.storage.getAllClients();

        if (clients.length === 0) {
            container.innerHTML =
                '<p style="text-align: center; color: #999; padding-top: 100px;">Нет данных для отображения</p>';
            if (this.chart) {
                this.chart.destroy();
                this.chart = null;
            }
            return;
        }

        container.innerHTML = '<canvas id="statsChart"></canvas>';
        const canvas = document.getElementById('statsChart') as HTMLCanvasElement;

        if (this.chart) this.chart.destroy();

        let labels: string[] = [];
        let data: number[] = [];
        let colors: string[] = [];

        if (type === 'status') {
            STATUS_ORDER.forEach((status) => {
                if (!allowedStatuses.includes(status)) return;

                const count = clients.filter((c) => c.status === status).length;
                if (count === 0) return;
                const config = this.statusConfig[status];
                labels.push(config.label);
                data.push(count);
                colors.push(config.color);
            });
        } else if (type === 'funnel') {
            const funnelCounts: Record<string, number> = {};
            clients.forEach((c) => {
                if (!allowedStatuses.includes(c.status)) return;

                const funnel = c.directionAndFunnel || 'Не указана';
                funnelCounts[funnel] = (funnelCounts[funnel] || 0) + 1;
            });

            const sortedFunnels = Object.entries(funnelCounts).sort((a, b) =>
                a[0].localeCompare(b[0], 'ru')
            );

            labels = sortedFunnels.map(([name]) => name);
            data = sortedFunnels.map(([, count]) => count);
            colors = sortedFunnels.map(() => '#2196f3');
        }

        if (data.length === 0) {
            container.innerHTML =
                '<p style="text-align: center; color: #999; padding-top: 100px;">Нет данных для этого графика</p>';
            return;
        }

        this.chart = new Chart<'bar', number[], string>(canvas, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: type === 'status' ? 'Количество клиентов' : 'Количество сделок',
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
                        ticks: {
                            precision: 0,
                            stepSize: 50
                        }
                    },
                    y: {
                        ticks: { autoSkip: false }
                    }
                }
            }
        });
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
                    historyContainer.innerHTML = '<p>Не удалось загрузить историю версий.</p>';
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

        await this.settingsService.saveSettings({
            baseUrl: baseUrlInput.value.trim(),
            theme: themeSelect.value as Theme,
            diagnosticsEnabled: diagCheckbox.checked
        });

        this.diag.setEnabled(diagCheckbox.checked);

        await applyTheme();
    }

    // ====CLOUD SYNC (YANDEX.DISK)============================

    private async setupCloud(): Promise<void> {
        const connectBtn = document.getElementById('cloudConnectBtn') as HTMLButtonElement;
        const uploadBtn = document.getElementById('cloudUploadBtn') as HTMLButtonElement;
        const openCloudBtn = document.getElementById('cloudOpenBtn') as HTMLAnchorElement;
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
                        '<div class="cloud-empty">Бэкапов пока нет. Нажмите «Сохранить в облако», чтобы создать первый.</div>';
                    return;
                }

                backupsEl.innerHTML = files
                    .map(
                        (f) => `
                    <div class="cloud-backup-item">
                        <span class="cloud-backup-name">${f.name}</span>
                        <span class="cloud-backup-date">${new Date(f.modified).toLocaleString('ru-RU')}</span>
                        <button data-path="${f.path}" class="btn-small restore-btn">${getIcon('download', 13)} Восстановить</button>
                        <button data-path="${f.path}" class="btn-small delete-btn" title="Удалить бэкап">${getIcon('trash', 13)}</button>
                    </div>
                `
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
                    '<div class="cloud-empty">Подключитесь к Яндекс.Диску, чтобы увидеть бэкапы.</div>';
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

            const imported = JSON.parse(data);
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

        document.querySelectorAll('.chart-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const type = (e.target as HTMLElement).dataset.chart as 'status' | 'funnel';
                void this.renderChart(type);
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
    }

    private async renderTableTab(): Promise<void> {
        const container = document.getElementById('tableContainer');
        if (!container) return;

        await loadTableSettings();
        renderTable(container, this.statusConfig);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const app = new OptionsApp();
    void app.init();
});
