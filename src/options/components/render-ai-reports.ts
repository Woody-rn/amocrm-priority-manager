import * as XLSX from 'xlsx';
import type { Client } from '../../shared/types';
import { StorageService } from '../../shared/storage';
import { SettingsService } from '../../shared/settings';
import { AI_PRESETS } from '../../shared/ai/presets';
import {
    LossAnalysisService,
    type LossDealRecord,
    type PortfolioOutcome
} from '../../shared/ai/loss-analysis.service';
import { LOSS_REASON_CATEGORIES } from '../../shared/ai/loss-reasons.catalog';
import { getIcon, type IconName } from '../../shared/icons';
import { showOptionsToast } from './toast';

interface ReportNavDef {
    id: string;
    label: string;
    title: string;
    icon: IconName;
}

const REPORT_SECTIONS: ReportNavDef[] = [
    {
        id: 'loss-reasons',
        label: 'Причины отказов',
        title: 'Анализ портфеля и причин отказов',
        icon: 'warning'
    },
    {
        id: 'competitors',
        label: 'Карта конкурентов',
        title: 'Карта конкурентов (по разобранным сделкам)',
        icon: 'columns'
    },
    {
        id: 'stalled',
        label: 'Аудит зависших сделок',
        title: 'Аудит зависших сделок (кого пора дожать)',
        icon: 'statusPassive'
    }
];

let activeReportId = 'loss-reasons';

function normalizeDomain(raw: string): string {
    const clean = (raw || '').trim().replace(/\/+$/, '');
    if (!clean) return '';
    return clean.startsWith('http') ? clean : `https://${clean}`;
}

export async function renderAiReports(container: HTMLElement): Promise<void> {
    container.innerHTML = '';

    const layout = document.createElement('div');
    layout.className = 'settings-layout';

    const sidebar = document.createElement('aside');
    sidebar.className = 'settings-sidebar';

    const main = document.createElement('div');
    main.className = 'settings-main';

    const navButtons: HTMLButtonElement[] = [];

    const renderActiveSection = async () => {
        main.innerHTML = '';
        const sec = REPORT_SECTIONS.find((s) => s.id === activeReportId) || REPORT_SECTIONS[0];

        const panel = document.createElement('div');
        panel.className = 'settings-subpanel';
        panel.style.display = 'flex';

        const heading = document.createElement('h2');
        heading.className = 'settings-page-title';
        heading.innerHTML = `${getIcon(sec.icon, 20)} ${sec.title}`;
        panel.appendChild(heading);

        if (sec.id === 'loss-reasons') {
            await renderLossReasonsReport(panel);
        } else if (sec.id === 'competitors') {
            await renderCompetitorsReport(panel);
        } else {
            await renderStalledDealsReport(panel);
        }

        main.appendChild(panel);
    };

    REPORT_SECTIONS.forEach((sec) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `settings-nav-item${sec.id === activeReportId ? ' is-active' : ''}`;
        btn.innerHTML = `${getIcon(sec.icon, 16)}<span>${sec.label}</span>`;

        btn.addEventListener('click', () => {
            activeReportId = sec.id;
            navButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
            void renderActiveSection();
        });

        navButtons.push(btn);
        sidebar.appendChild(btn);
    });

    layout.appendChild(sidebar);
    layout.appendChild(main);
    container.appendChild(layout);

    await renderActiveSection();
}

async function renderStalledDealsReport(parent: HTMLElement): Promise<void> {
    const storage = new StorageService();
    const lossService = new LossAnalysisService();
    const settingsService = new SettingsService();

    const [allClients, settings] = await Promise.all([
        storage.getAllClients(),
        settingsService.getSettings()
    ]);

    const baseUrl = normalizeDomain(settings.baseUrl);
    const activeClientMap = new Map(
        allClients.filter((c) => !c.isInactive && c.leadId).map((c) => [c.leadId!, c])
    );

    let funnelFilter = 'all';
    let searchQuery = '';
    let lastRecheckedId: string | null = null;

    const controlCard = document.createElement('div');
    controlCard.className = 'options-card';

    const listCard = document.createElement('div');
    listCard.className = 'options-card';

    parent.appendChild(controlCard);
    parent.appendChild(listCard);

    const renderList = async () => {
        const cache = await lossService.getCache();
        const stalledAll = Object.values(cache)
            .filter((r) => r.stage === 'in_progress' && activeClientMap.has(r.leadId))
            .sort((a, b) => a.leadName.localeCompare(b.leadName, 'ru'));

        const availableFunnels = Array.from(
            new Set(
                stalledAll
                    .map((r) => (r.funnel || '').split(':')[0].trim())
                    .filter((name) => name.length > 0)
            )
        ).sort();

        const q = searchQuery.trim().toLowerCase();
        const filtered = stalledAll.filter((r) => {
            if (funnelFilter !== 'all') {
                const fName = (r.funnel || '').split(':')[0].trim();
                if (fName !== funnelFilter) return false;
            }
            if (q) {
                const hay = `${r.leadName} ${r.funnel} ${r.summary}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        controlCard.innerHTML = `
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;">
                <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px;">
                    <label style="font-size: 13px; font-weight: 600;">Воронка:</label>
                    <select id="stalledFunnelSelect" style="padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-card, #fff); color: var(--text-main, #1e293b); font-size: 13px;">
                        <option value="all" ${funnelFilter === 'all' ? 'selected' : ''}>Все воронки</option>
                        ${availableFunnels.map((f) => `<option value="${escapeHtml(f)}" ${funnelFilter === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
                    </select>
                    <input type="text" id="stalledSearchInput" value="${escapeHtml(searchQuery)}" placeholder="Поиск по компании или выводу ИИ..." style="padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-card, #fff); color: var(--text-main, #1e293b); font-size: 13px; min-width: 240px;">
                    <span style="font-size: 12px; color: var(--text-muted, #64748b);">
                        Показано: <strong>${filtered.length}</strong> из ${stalledAll.length}
                    </span>
                </div>
                <button type="button" id="exportStalledExcelBtn" class="btn" ${filtered.length === 0 ? 'disabled' : ''}>
                    ${getIcon('download', 14)} Excel
                </button>
            </div>
        `;

        controlCard.querySelector<HTMLSelectElement>('#stalledFunnelSelect')?.addEventListener('change', (e) => {
            funnelFilter = (e.target as HTMLSelectElement).value || 'all';
            void renderList();
        });

        const searchInput = controlCard.querySelector<HTMLInputElement>('#stalledSearchInput');
        searchInput?.addEventListener('input', () => {
            searchQuery = searchInput.value;
            void renderList();
        });
        if (searchQuery && searchInput) {
            searchInput.focus();
            searchInput.setSelectionRange(searchQuery.length, searchQuery.length);
        }

        controlCard.querySelector<HTMLButtonElement>('#exportStalledExcelBtn')?.addEventListener('click', () => {
            exportLossRecordsToExcel(filtered, baseUrl);
        });

        listCard.innerHTML =
            filtered.length === 0
                ? '<p style="margin: 0; font-size: 13px; color: var(--text-muted, #64748b);">Нет зависших сделок по выбранному фильтру. Сначала запустите разбор портфеля во вкладке «Причины отказов».</p>'
                : `
            <div style="overflow-x: auto;">
                <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 12px;">
                    <thead>
                        <tr>
                            <th style="text-align: left; padding: 8px;">Компания / Сделка</th>
                            <th style="text-align: left; padding: 8px;">На чём остановились (ИИ)</th>
                            <th style="text-align: center; padding: 8px; width: 48px;" title="Перепроверить сделку через ИИ">↻</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${filtered
                    .map((r) => {
                        const href = r.leadUrl.startsWith('http')
                            ? r.leadUrl
                            : baseUrl
                                ? `${baseUrl}${r.leadUrl}`
                                : '#';
                        const isHighlighted = r.leadId === lastRecheckedId;
                        const rowBg = isHighlighted
                            ? 'background: rgba(37, 99, 235, 0.09); transition: background 0.8s ease;'
                            : '';
                        return `
                                    <tr data-row-lead="${escapeHtml(r.leadId)}" style="border-top: 1px solid var(--border-color, #e2e8f0); ${rowBg}">
                                        <td style="padding: 8px; font-weight: 600; min-width: 220px;">
                                            <a href="${href}" target="_blank" rel="noopener noreferrer" style="color: var(--primary-color, #2563eb); text-decoration: none;">
                                                ${escapeHtml(r.leadName)}
                                            </a>
                                            ${r.funnel ? `<div style="font-size: 11px; font-weight: 400; color: var(--text-muted, #64748b);">${escapeHtml(r.funnel)}</div>` : ''}
                                        </td>
                                        <td style="padding: 8px; color: var(--text-main, #334155);">${escapeHtml(r.summary)}</td>
                                        <td style="padding: 8px; text-align: center;">
                                            <button type="button" class="btn btn-small" data-recheck-lead="${escapeHtml(r.leadId)}" title="Обновить ИИ-вывод по этой сделке">↻</button>
                                        </td>
                                    </tr>
                                `;
                    })
                    .join('')}
                    </tbody>
                </table>
            </div>
        `;

        listCard.querySelectorAll<HTMLButtonElement>('button[data-recheck-lead]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const leadId = btn.dataset.recheckLead;
                const client = leadId ? activeClientMap.get(leadId) : undefined;
                if (!client || !leadId) return;

                btn.disabled = true;
                btn.textContent = '⏳';
                try {
                    await lossService.analyzeBatch([client]);
                    lastRecheckedId = leadId;
                    showOptionsToast(`Сделка «${client.name}» обновлена`);
                    await renderList();
                    setTimeout(() => {
                        const row = listCard.querySelector<HTMLElement>(`tr[data-row-lead="${leadId}"]`);
                        if (row) row.style.background = 'transparent';
                        lastRecheckedId = null;
                    }, 3000);
                } catch (err) {
                    alert(`Ошибка обновления: ${(err as Error).message}`);
                    btn.disabled = false;
                    btn.textContent = '↻';
                }
            });
        });
    };

    await renderList();
}


function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
async function renderLossReasonsReport(parent: HTMLElement): Promise<void> {
    const storage = new StorageService();
    const settingsService = new SettingsService();
    const lossService = new LossAnalysisService();

    let funnelFilter = 'all';
    let selectedCategoryId: string | null = null;
    let selectedStageFilter: PortfolioOutcome | 'all_losses' = 'all_losses';
    let isRunning = false;
    let stopRequested = false;

    const controlCard = document.createElement('div');
    controlCard.className = 'options-card';

    const portfolioBar = document.createElement('div');
    portfolioBar.style.cssText =
        'display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px;';

    const statsGrid = document.createElement('div');
    statsGrid.style.cssText =
        'display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px;';

    const dealsCard = document.createElement('div');
    dealsCard.className = 'options-card';

    parent.appendChild(controlCard);
    parent.appendChild(portfolioBar);
    parent.appendChild(statsGrid);
    parent.appendChild(dealsCard);

    const refreshLiveStats = async (baseUrl: string) => {
        const [allClients, freshCache] = await Promise.all([
            storage.getAllClients(),
            lossService.getCache()
        ]);

        const freshCandidates: Client[] = lossService.filterActivePortfolio(allClients, funnelFilter);
        const freshAnalyzed: LossDealRecord[] = freshCandidates
            .map((c: Client) => freshCache[c.leadId!])
            .filter((r: LossDealRecord | undefined): r is LossDealRecord => Boolean(r));

        const freshLosses = freshAnalyzed.filter(
            (r) => r.stage === 'before_demo' || r.stage === 'after_demo'
        );

        const countSpan = controlCard.querySelector('#lossAnalyzedCountSpan');
        if (countSpan) countSpan.textContent = String(freshAnalyzed.length);

        renderPortfolioCounters(portfolioBar, freshAnalyzed, selectedStageFilter, (nextStage) => {
            selectedStageFilter = nextStage;
            selectedCategoryId = null;
            void refreshLiveStats(baseUrl);
        });

        renderStageColumnCards(statsGrid, freshLosses, selectedCategoryId, (catId) => {
            selectedCategoryId = selectedCategoryId === catId ? null : catId;
            selectedStageFilter = 'all_losses';
            void refreshLiveStats(baseUrl);
        });

        renderAnalyzedDealsTable(
            dealsCard,
            freshAnalyzed,
            selectedStageFilter,
            selectedCategoryId,
            baseUrl,
            () => {
                selectedCategoryId = null;
                selectedStageFilter = 'all_losses';
                void refreshLiveStats(baseUrl);
            }
        );
    };

    const renderContent = async () => {
        const [allClients, cache, settings] = await Promise.all([
            storage.getAllClients(),
            lossService.getCache(),
            settingsService.getSettings()
        ]);

        const baseUrl = normalizeDomain(settings.baseUrl);
        const availableFunnels: string[] = Array.from(
            new Set(
                allClients
                    .filter((c: Client) => !c.isInactive && Boolean(c.directionAndFunnel))
                    .map((c: Client) => c.directionAndFunnel!.split(':')[0].trim())
                    .filter((name: string) => name.length > 0)
            )
        ).sort();

        const candidates: Client[] = lossService.filterActivePortfolio(allClients, funnelFilter);
        const unanalyzed: Client[] = candidates.filter((c: Client) => !cache[c.leadId!]);

        const analyzedRecords: LossDealRecord[] = candidates
            .map((c: Client) => cache[c.leadId!])
            .filter((r: LossDealRecord | undefined): r is LossDealRecord => Boolean(r));

        const providerLabel = AI_PRESETS[settings.aiProvider]?.label || settings.aiProvider;
        const recheckLabel =
            funnelFilter === 'all'
                ? `Перепроверить все (${candidates.length})`
                : `Перепроверить воронку (${candidates.length})`;

        controlCard.innerHTML = `
            <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;">
                <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px;">
                    <label style="font-size: 13px; font-weight: 600;">Воронка:</label>
                    <select id="lossFunnelSelect" style="padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-card, #fff); color: var(--text-main, #1e293b); font-size: 13px;">
                        <option value="all" ${funnelFilter === 'all' ? 'selected' : ''}>Все воронки</option>
                        ${availableFunnels.map((f) => `<option value="${escapeHtml(f)}" ${funnelFilter === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
                    </select>
                    <span style="font-size: 12px; color: var(--text-muted, #64748b);">
                        Активных сделок: <strong>${candidates.length}</strong> · Разобрано: <strong id="lossAnalyzedCountSpan">${analyzedRecords.length}</strong> · Провайдер: <strong>${escapeHtml(providerLabel)}</strong>
                    </span>
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 8px;">
                    <button type="button" id="runLossAnalysisBtn" class="btn btn-primary" ${isRunning || unanalyzed.length === 0 ? 'disabled' : ''}>
                        ${getIcon('ai', 15)} ${unanalyzed.length > 0 ? `Разобрать новые (${unanalyzed.length})` : 'Все активные разобраны'}
                    </button>
                    <button type="button" id="recheckFunnelBtn" class="btn" ${isRunning || candidates.length === 0 ? 'disabled' : ''} title="Заново проанализировать сделки текущей воронки без удаления остального кэша">
                        ${getIcon('reset', 14)} ${recheckLabel}
                    </button>
                    <button type="button" id="stopLossAnalysisBtn" class="btn btn-danger" style="display: ${isRunning ? 'inline-flex' : 'none'};">
                        ⏹ Пауза
                    </button>
                    <button type="button" id="exportLossExcelBtn" class="btn" ${analyzedRecords.length === 0 ? 'disabled' : ''}>
                        ${getIcon('download', 14)} Excel
                    </button>
                    <button type="button" id="clearLossCacheBtn" class="btn btn-danger" ${Object.keys(cache).length === 0 ? 'disabled' : ''} title="Очистить кэш разобранных сделок">
                        ${getIcon('trash', 14)}
                    </button>
                </div>
            </div>
            <div id="lossProgressRow" style="display: none; margin-top: 10px; font-size: 12px; color: var(--primary-color, #2563eb); font-weight: 500;"></div>
        `;
        controlCard.querySelector<HTMLSelectElement>('#lossFunnelSelect')?.addEventListener('change', (e) => {
            funnelFilter = (e.target as HTMLSelectElement).value || 'all';
            selectedCategoryId = null;
            void renderContent();
        });

        controlCard.querySelector<HTMLButtonElement>('#stopLossAnalysisBtn')?.addEventListener('click', () => {
            stopRequested = true;
            const stopBtn = controlCard.querySelector<HTMLButtonElement>('#stopLossAnalysisBtn');
            const progressEl = controlCard.querySelector<HTMLElement>('#lossProgressRow');
            if (stopBtn) {
                stopBtn.disabled = true;
                stopBtn.textContent = '⏳ Останавливаем после пачки...';
            }
            if (progressEl) {
                progressEl.textContent = '⏳ Завершаем текущую пачку (10 шт.) и ставим на паузу...';
            }
        });

        const startBatchRun = async (targetList: Client[]) => {
            if (isRunning || targetList.length === 0) return;
            isRunning = true;
            stopRequested = false;

            const runBtn = controlCard.querySelector<HTMLButtonElement>('#runLossAnalysisBtn');
            const recheckBtn = controlCard.querySelector<HTMLButtonElement>('#recheckFunnelBtn');
            const stopBtn = controlCard.querySelector<HTMLButtonElement>('#stopLossAnalysisBtn');
            const progressEl = controlCard.querySelector<HTMLElement>('#lossProgressRow');

            if (runBtn) runBtn.disabled = true;
            if (recheckBtn) recheckBtn.disabled = true;
            if (stopBtn) {
                stopBtn.style.display = 'inline-flex';
                stopBtn.disabled = false;
                stopBtn.textContent = '⏹ Пауза';
            }
            if (progressEl) {
                progressEl.style.display = 'block';
                progressEl.textContent = `⏳ Загружаем первую пачку из amoCRM (0 из ${targetList.length})...`;
            }

            try {
                await lossService.analyzeBatch(
                    targetList,
                    (done, total, statusText) => {
                        if (progressEl) {
                            progressEl.textContent = statusText
                                ? `⏳ ${statusText}`
                                : `⏳ Разобрано сделок: ${done} из ${total}...`;
                        }
                        if (statusText?.startsWith('Разобрано и сохранено')) {
                            void refreshLiveStats(baseUrl);
                        }
                    },
                    () => stopRequested
                );

                if (stopRequested) {
                    showOptionsToast('Разбор поставлен на паузу — прогресс сохранён');
                } else {
                    showOptionsToast(`Готово! Обработано сделок: ${targetList.length}`);
                }
            } catch (err) {
                alert(`Ошибка ИИ-анализа: ${(err as Error).message}`);
            } finally {
                isRunning = false;
                stopRequested = false;
                await renderContent();
            }
        };

        controlCard.querySelector<HTMLButtonElement>('#runLossAnalysisBtn')?.addEventListener('click', () => {
            void startBatchRun(unanalyzed);
        });

        controlCard.querySelector<HTMLButtonElement>('#recheckFunnelBtn')?.addEventListener('click', () => {
            const scopeName = funnelFilter === 'all' ? 'всех активных сделок' : `воронки «${funnelFilter}»`;
            if (!confirm(`Заново проанализировать ${candidates.length} сделок (${scopeName}) через ИИ?`)) return;
            void startBatchRun(candidates);
        });

        controlCard.querySelector<HTMLButtonElement>('#exportLossExcelBtn')?.addEventListener('click', () => {
            void lossService.getCache().then((latestCache) => {
                const latestRecords = candidates
                    .map((c: Client) => latestCache[c.leadId!])
                    .filter((r: LossDealRecord | undefined): r is LossDealRecord => Boolean(r));
                exportLossRecordsToExcel(latestRecords, baseUrl);
            });
        });

        controlCard.querySelector<HTMLButtonElement>('#clearLossCacheBtn')?.addEventListener('click', async () => {
            if (!confirm('Очистить кэш ИИ-разбора сделок?')) return;
            await lossService.clearCache();
            selectedCategoryId = null;
            selectedStageFilter = 'all_losses';
            showOptionsToast('Кэш ИИ-разбора очищен');
            await renderContent();
        });

        await refreshLiveStats(baseUrl);
    };

    await renderContent();
}

function renderPortfolioCounters(
    container: HTMLElement,
    records: LossDealRecord[],
    selectedStage: PortfolioOutcome | 'all_losses',
    onSelect: (stage: PortfolioOutcome | 'all_losses') => void
): void {
    container.innerHTML = '';

    const items: Array<{
        id: PortfolioOutcome | 'all_losses';
        label: string;
        count: number;
        accent: string;
    }> = [
        {
            id: 'all_losses',
            label: 'Все отказы',
            count: records.filter((r) => r.stage === 'before_demo' || r.stage === 'after_demo').length,
            accent: '#ef4444'
        },
        {
            id: 'before_demo',
            label: 'Отказ до демо',
            count: records.filter((r) => r.stage === 'before_demo').length,
            accent: '#f59e0b'
        },
        {
            id: 'after_demo',
            label: 'Отказ после демо / КП',
            count: records.filter((r) => r.stage === 'after_demo').length,
            accent: '#dc2626'
        },
        {
            id: 'in_progress',
            label: 'В активной работе',
            count: records.filter((r) => r.stage === 'in_progress').length,
            accent: '#2563eb'
        },
        {
            id: 'won',
            label: 'Действующие / покупки',
            count: records.filter((r) => r.stage === 'won').length,
            accent: '#16a34a'
        }
    ];

    items.forEach((item) => {
        const active = selectedStage === item.id;
        const card = document.createElement('button');
        card.type = 'button';
        card.style.cssText = `
            text-align: left;
            padding: 10px 12px;
            border-radius: 10px;
            border: 1px solid ${active ? item.accent : 'var(--border-color, #e2e8f0)'};
            background: var(--bg-card, #ffffff);
            cursor: pointer;
            display: flex;
            flex-direction: column;
            gap: 4px;
            box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
        `;
        card.innerHTML = `
            <span style="font-size: 11px; color: var(--text-muted, #64748b); font-weight: 500;">${item.label}</span>
            <strong style="font-size: 18px; color: ${item.accent}; line-height: 1.2;">${item.count}</strong>
        `;
        card.addEventListener('click', () => onSelect(item.id));
        container.appendChild(card);
    });
}

function renderStageColumnCards(
    container: HTMLElement,
    records: LossDealRecord[],
    selectedCategoryId: string | null,
    onSelectCategory: (catId: string) => void
): void {
    container.innerHTML = '';

    const stages: Array<{ id: 'before_demo' | 'after_demo'; title: string; color: string }> = [
        { id: 'before_demo', title: 'Почему отказываются от демонстрации', color: '#f59e0b' },
        { id: 'after_demo', title: 'Почему не покупают после демо / КП', color: '#ef4444' }
    ];

    stages.forEach((st) => {
        const card = document.createElement('div');
        card.className = 'options-card';
        card.style.marginBottom = '0';

        const stageRecords = records.filter((r) => r.stage === st.id);
        const total = stageRecords.length;

        const header = document.createElement('h3');
        header.style.cssText =
            'margin: 0 0 12px; font-size: 14px; display: flex; justify-content: space-between; align-items: center;';
        header.innerHTML = `<span>${st.title}</span><span style="font-size: 12px; color: var(--text-muted, #64748b); font-weight: 500;">Всего: ${total}</span>`;
        card.appendChild(header);

        const cats = LOSS_REASON_CATEGORIES.filter((c) => c.stage === st.id)
            .map((c) => {
                const count = stageRecords.filter((r) => r.categoryId === c.id).length;
                const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                return { ...c, count, pct };
            })
            .sort((a, b) => b.count - a.count);

        const list = document.createElement('div');
        list.style.cssText = 'display: flex; flex-direction: column; gap: 10px;';

        cats.forEach((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            const row = document.createElement('button');
            row.type = 'button';
            row.style.cssText = `
                text-align: left;
                border: 1px solid ${isSelected ? st.color : 'var(--border-color, #e2e8f0)'};
                background: ${isSelected ? 'rgba(37, 99, 235, 0.06)' : 'transparent'};
                border-radius: 8px;
                padding: 8px 10px;
                cursor: pointer;
                display: flex;
                flex-direction: column;
                gap: 5px;
                transition: border-color 0.15s ease;
            `;
            row.title = `${cat.hint}\nКлик — отфильтровать сделки по этой причине`;

            row.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 12px;">
                    <span style="font-weight: 600; color: var(--text-main, #1e293b);">${escapeHtml(cat.label)}</span>
                    <span style="white-space: nowrap; font-weight: 700; color: var(--text-main, #1e293b);">${cat.pct}% <span style="font-weight: 400; color: var(--text-muted, #64748b);">(${cat.count})</span></span>
                </div>
                <div style="width: 100%; height: 6px; border-radius: 999px; background: var(--border-color, #e2e8f0); overflow: hidden;">
                    <div style="width: ${cat.pct}%; height: 100%; background: ${st.color}; border-radius: 999px;"></div>
                </div>
            `;

            row.addEventListener('click', () => onSelectCategory(cat.id));
            list.appendChild(row);
        });

        card.appendChild(list);
        container.appendChild(card);
    });
}
function formatStageLabel(stage: PortfolioOutcome): string {
    if (stage === 'before_demo') return 'Отказ до демо';
    if (stage === 'after_demo') return 'Отказ после демо';
    if (stage === 'won') return 'Действующий';
    return 'В работе';
}

function renderAnalyzedDealsTable(
    card: HTMLElement,
    records: LossDealRecord[],
    selectedStage: PortfolioOutcome | 'all_losses',
    selectedCategoryId: string | null,
    baseUrl: string,
    onResetFilter: () => void
): void {
    const filtered = records.filter((r) => {
        if (selectedCategoryId) {
            return r.categoryId === selectedCategoryId;
        }
        if (selectedStage === 'all_losses') {
            return r.stage === 'before_demo' || r.stage === 'after_demo';
        }
        return r.stage === selectedStage;
    });

    const sorted = [...filtered].sort(
        (a, b) => new Date(b.analyzedAt).getTime() - new Date(a.analyzedAt).getTime()
    );

    const activeCatLabel = selectedCategoryId
        ? records.find((r) => r.categoryId === selectedCategoryId)?.categoryLabel || selectedCategoryId
        : null;

    card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap;">
            <h3 style="margin: 0; font-size: 15px;">
                Сделки по фильтру (${sorted.length})${activeCatLabel ? ` · «${escapeHtml(activeCatLabel)}»` : ''}
            </h3>
            ${activeCatLabel ? '<button type="button" id="resetLossCatFilterBtn" class="btn btn-small">Показать все отказы</button>' : ''}
        </div>
        ${
        sorted.length === 0
            ? '<p style="margin: 0; font-size: 13px; color: var(--text-muted, #64748b);">Нет сделок по выбранному фильтру. Нажмите «Разобрать активные» сверху.</p>'
            : `
            <div style="overflow-x: auto;">
                <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 12px;">
                    <thead>
                        <tr>
                            <th style="text-align: left; padding: 8px;">Компания / Сделка</th>
                            <th style="text-align: left; padding: 8px;">Корзина</th>
                            <th style="text-align: left; padding: 8px;">Причина / Статус</th>
                            <th style="text-align: left; padding: 8px;">Конкурент</th>
                            <th style="text-align: left; padding: 8px;">Вывод ИИ</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${sorted
                .map((r) => {
                    const href = r.leadUrl.startsWith('http')
                        ? r.leadUrl
                        : baseUrl
                            ? `${baseUrl}${r.leadUrl}`
                            : '#';
                    return `
                                    <tr style="border-top: 1px solid var(--border-color, #e2e8f0);">
                                        <td style="padding: 8px; font-weight: 600;">
                                            <a href="${href}" target="_blank" rel="noopener noreferrer" style="color: var(--primary-color, #2563eb); text-decoration: none;">
                                                ${escapeHtml(r.leadName)}
                                            </a>
                                            ${r.funnel ? `<div style="font-size: 11px; font-weight: 400; color: var(--text-muted, #64748b);">${escapeHtml(r.funnel)}</div>` : ''}
                                        </td>
                                        <td style="padding: 8px; white-space: nowrap;">${formatStageLabel(r.stage)}</td>
                                        <td style="padding: 8px; font-weight: 500;">${escapeHtml(r.categoryLabel)}</td>
                                        <td style="padding: 8px;">${r.competitor ? escapeHtml(r.competitor) : '—'}</td>
                                        <td style="padding: 8px; color: var(--text-main, #334155);">${escapeHtml(r.summary)}</td>
                                    </tr>
                                `;
                })
                .join('')}
                    </tbody>
                </table>
            </div>
        `
    }
    `;

    card.querySelector('#resetLossCatFilterBtn')?.addEventListener('click', onResetFilter);
}

function normalizeCompetitorName(raw: string): string {
    const clean = raw.trim();
    const low = clean.toLowerCase();
    if (low.includes('autocad') || low.includes('автокад')) return 'AutoCAD';
    if (low.includes('консультант')) return 'КонсультантПлюс';
    if (low.includes('гарант')) return 'Гарант';
    if (low.includes('компас') || low.includes('kompas')) return 'Компас-3D';
    if (low.includes('revit') || low.includes('ревит')) return 'Revit';
    if (low.includes('актион') || low.includes('система ')) return 'Актион';
    if (low.includes('credo') || low.includes('кредо')) return 'Credo';
    if (low.includes('civil') || low.includes('сивил')) return 'Civil 3D';
    return clean;
}
async function renderCompetitorsReport(parent: HTMLElement): Promise<void> {
    const lossService = new LossAnalysisService();
    const settingsService = new SettingsService();
    const [cache, settings] = await Promise.all([
        lossService.getCache(),
        settingsService.getSettings()
    ]);

    const baseUrl = normalizeDomain(settings.baseUrl);
    const allWithCompetitors = Object.values(cache).filter((r) => Boolean(r.competitor));

    const card = document.createElement('div');
    card.className = 'options-card';

    const detailsCard = document.createElement('div');
    detailsCard.className = 'options-card';
    detailsCard.style.display = 'none';

    if (allWithCompetitors.length === 0) {
        card.innerHTML = `
            <p style="margin: 0; font-size: 13px; color: var(--text-muted, #64748b);">
                Пока нет данных о конкурентах. Сначала запустите разбор сделок во вкладке «Причины отказов» — конкуренты подтянутся сюда автоматически без повторных запросов к ИИ.
            </p>
        `;
        parent.appendChild(card);
        return;
    }

    const availableFunnels = Array.from(
        new Set(
            allWithCompetitors
                .map((r) => (r.funnel || '').split(':')[0].trim())
                .filter((name) => name.length > 0)
        )
    ).sort();

    let funnelFilter = 'all';
    let selectedComp: string | null = null;

    const getFilteredData = () => {
        const records =
            funnelFilter === 'all'
                ? allWithCompetitors
                : allWithCompetitors.filter(
                    (r) => (r.funnel || '').split(':')[0].trim() === funnelFilter
                );

        const counts = new Map<string, LossDealRecord[]>();
        for (const r of records) {
            const parts = r.competitor!
                .split(/[,;/]+|\s+и\s+/i)
                .map((p) => normalizeCompetitorName(p))
                .filter(Boolean);

            const uniqueInDeal = Array.from(new Set(parts));
            for (const comp of uniqueInDeal) {
                const list = counts.get(comp) || [];
                list.push(r);
                counts.set(comp, list);
            }
        }

        const sorted = Array.from(counts.entries()).sort((a, b) => b[1].length - a[1].length);
        return { records, counts, sorted };
    };

    const renderCompDetails = (counts: Map<string, LossDealRecord[]>) => {
        if (!selectedComp) {
            detailsCard.style.display = 'none';
            return;
        }
        const items = counts.get(selectedComp) || [];
        detailsCard.style.display = 'block';
        detailsCard.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <h3 style="margin: 0; font-size: 15px;">Компании с «${escapeHtml(selectedComp)}» (${items.length})</h3>
                <button type="button" id="closeCompDetailsBtn" class="btn btn-small">Закрыть</button>
            </div>
            <div style="overflow-x: auto;">
                <table class="data-table" style="width: 100%; border-collapse: collapse; font-size: 12px;">
                    <thead>
                        <tr>
                            <th style="text-align: left; padding: 8px;">Компания / Сделка</th>
                            <th style="text-align: left; padding: 8px;">Корзина</th>
                            <th style="text-align: left; padding: 8px;">Вывод ИИ</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items
            .map((r) => {
                const href = r.leadUrl.startsWith('http')
                    ? r.leadUrl
                    : baseUrl
                        ? `${baseUrl}${r.leadUrl}`
                        : '#';
                return `
                                    <tr style="border-top: 1px solid var(--border-color, #e2e8f0);">
                                        <td style="padding: 8px; font-weight: 600;">
                                            <a href="${href}" target="_blank" rel="noopener noreferrer" style="color: var(--primary-color, #2563eb); text-decoration: none;">
                                                ${escapeHtml(r.leadName)}
                                            </a>
                                            ${r.funnel ? `<div style="font-size: 11px; font-weight: 400; color: var(--text-muted, #64748b);">${escapeHtml(r.funnel)}</div>` : ''}
                                        </td>
                                        <td style="padding: 8px; white-space: nowrap;">${formatStageLabel(r.stage)}</td>
                                        <td style="padding: 8px;">${escapeHtml(r.summary)}</td>
                                    </tr>
                                `;
            })
            .join('')}
                    </tbody>
                </table>
            </div>
        `;
        detailsCard.querySelector('#closeCompDetailsBtn')?.addEventListener('click', () => {
            selectedComp = null;
            renderAll();
        });
    };

    const renderAll = () => {
        const { records, counts, sorted } = getFilteredData();

        card.innerHTML = `
            <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px;">
                <h3 style="margin: 0; font-size: 15px;">Упоминания конкурентов в портфеле (${records.length} сделок)</h3>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <label style="font-size: 13px; font-weight: 600;">Воронка:</label>
                    <select id="compFunnelSelect" style="padding: 5px 10px; border-radius: 6px; border: 1px solid var(--border-color, #cbd5e1); background: var(--bg-card, #fff); color: var(--text-main, #1e293b); font-size: 13px;">
                        <option value="all" ${funnelFilter === 'all' ? 'selected' : ''}>Все воронки</option>
                        ${availableFunnels.map((f) => `<option value="${escapeHtml(f)}" ${funnelFilter === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div style="display: flex; flex-direction: column; gap: 10px;">
                ${sorted
            .map(([comp, items]) => {
                const pct = records.length > 0 ? Math.round((items.length / records.length) * 100) : 0;
                const isSel = selectedComp === comp;
                return `
                            <button type="button" data-comp="${escapeHtml(comp)}" style="text-align: left; border: 1px solid ${isSel ? '#8b5cf6' : 'var(--border-color, #e2e8f0)'}; background: ${isSel ? 'rgba(139, 92, 246, 0.06)' : 'transparent'}; border-radius: 8px; padding: 10px 12px; cursor: pointer;">
                                <div style="display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: var(--text-main, #1e293b);">
                                    <span>${escapeHtml(comp)}</span>
                                    <span>${pct}% (${items.length})</span>
                                </div>
                                <div style="width: 100%; height: 6px; border-radius: 999px; background: var(--border-color, #e2e8f0); overflow: hidden;">
                                    <div style="width: ${pct}%; height: 100%; background: #8b5cf6; border-radius: 999px;"></div>
                                </div>
                            </button>
                        `;
            })
            .join('')}
            </div>
        `;

        card.querySelector<HTMLSelectElement>('#compFunnelSelect')?.addEventListener('change', (e) => {
            funnelFilter = (e.target as HTMLSelectElement).value || 'all';
            selectedComp = null;
            renderAll();
        });

        card.querySelectorAll<HTMLButtonElement>('button[data-comp]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const comp = btn.dataset.comp || null;
                selectedComp = selectedComp === comp ? null : comp;
                renderAll();
            });
        });

        renderCompDetails(counts);
    };

    renderAll();
    parent.appendChild(card);
    parent.appendChild(detailsCard);
}

function exportLossRecordsToExcel(records: LossDealRecord[], baseUrl: string): void {
    const rows = records.map((r) => ({
        'Идентификатор': r.leadId,
        'Компания / Сделка': r.leadName,
        'Воронка и этап': r.funnel,
        'Корзина портфеля': formatStageLabel(r.stage),
        'Причина / Статус': r.categoryLabel,
        'Конкурент': r.competitor || '',
        'Вывод ИИ': r.summary,
        'Ссылка': r.leadUrl.startsWith('http') ? r.leadUrl : baseUrl ? `${baseUrl}${r.leadUrl}` : r.leadUrl
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Анализ портфеля');
    const dateStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `amo_portfolio_analysis_${dateStr}.xlsx`);
}
