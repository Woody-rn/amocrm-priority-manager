import { Chart } from 'chart.js/auto';
import type { ClientStatus, StatusConfig } from '../../shared/types';
import { STATUS_ORDER } from '../../shared/statuses';
import { STORAGE_KEYS } from '../../shared/constants';
import { StorageService } from '../../shared/storage';
import { KodeksStorageService } from '../../shared/kodeks-storage.service';
import { getStatusIconBox } from '../../shared/icons';
import { hexToRgba } from '../../shared/utils/color-math';
import { applyTableFilters } from './render-table';

export type AnalyticsChartType = 'heatmap' | 'funnel' | 'kodeks';

export class AnalyticsChartRenderer {
    private storage = new StorageService();
    private kodeksStorage = new KodeksStorageService();
    private chart: Chart<'bar', number[], string> | null = null;
    private currentType: AnalyticsChartType = 'heatmap';
    private statusConfig: Record<ClientStatus, StatusConfig>;

    constructor(initialStatusConfig: Record<ClientStatus, StatusConfig>) {
        this.statusConfig = initialStatusConfig;
    }

    setStatusConfig(config: Record<ClientStatus, StatusConfig>): void {
        this.statusConfig = config;
    }

    getCurrentType(): AnalyticsChartType {
        return this.currentType;
    }

    async render(type: AnalyticsChartType = this.currentType): Promise<void> {
        this.currentType = type;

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
            this.destroyChart();
            return;
        }

        if (type === 'heatmap') {
            this.destroyChart();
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
                    const barColor = st === 'unclear' ? '#64748b' : cfg.color;
                    const barBg = hexToRgba(barColor, 0.55);
                    const barBorder = hexToRgba(barColor, 0.85);

                    const statusCell = `<div class="heatmap-row-status" title="${cfg.fullLabel}">${getStatusIconBox(cfg, 18, 11)}<span>${cfg.label}</span></div>`;
                    return `<tr><td>${statusCell}</td>${cells}<td class="heatmap-total-col heatmap-total-col--bar"><div class="heatmap-databar" style="width: calc(${barPct}% - 8px); background-color: ${barBg}; border-color: ${barBorder};"></div><span class="heatmap-total-val">${totalCount}</span></td></tr>`;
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
            this.destroyChart();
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
                    const barBg = hexToRgba(st.color, 0.5);
                    const barBorder = hexToRgba(st.color, 0.8);

                    return `<tr><td><strong>${st.label}</strong></td>${cells}<td class="heatmap-total-col heatmap-total-col--bar"><div class="heatmap-databar" style="width: calc(${barPct}% - 8px); background-color: ${barBg}; border-color: ${barBorder};"></div><span class="heatmap-total-val">${totalCount}</span></td></tr>`;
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

        this.destroyChart();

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
                labels,
                datasets: [
                    {
                        label: 'Количество сделок',
                        data,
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

    private destroyChart(): void {
        if (this.chart) {
            this.chart.destroy();
            this.chart = null;
        }
    }

    private escapeAttr(s: string): string {
        return s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
}
