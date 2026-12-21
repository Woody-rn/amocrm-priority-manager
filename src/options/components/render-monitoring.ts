import type { Client, KodeksCheckResult } from '../../shared/types';
import { StorageService } from '../../shared/storage';
import { SettingsService } from '../../shared/settings';
import { KodeksStorageService } from '../../shared/kodeks-storage.service';
import { KODEKS_CONFIG, STORAGE_KEYS } from '../../shared/constants';
import { getIcon } from '../../shared/icons';
import { exportToExcel } from '../../shared/utils/excel-export';
import {
    getDaysUntilDate,
    getStartOfTodayTimestamp,
    isDateExpired,
    parseEndOfDayTimestamp
} from '../../shared/utils/date-utils';
import { buildAmoEntityUrl } from '../../shared/utils/url-utils';

export type MonitoringFilter =
    | 'all'
    | 'soon_free'
    | 'our_expiring'
    | 'free'
    | 'due'
    | 'stop_list'
    | 'assigned_other'
    | 'assigned_us';

type MonitoringSortKey = 'companyName' | 'inn' | 'deals' | 'state' | 'partnerName' | 'till' | 'checkedAt';

interface CompanyMonitoringRow {
    inn: string;
    companyName: string;
    deals: Client[];
    record: KodeksCheckResult | null;
    isDue: boolean;
    daysLeft: number | null;
}

const storage = new StorageService();
const settingsService = new SettingsService();
const kodeksStorage = new KodeksStorageService();

let monitoringStorageListener:
    | ((changes: Record<string, chrome.storage.StorageChange>, namespace: string) => void)
    | null = null;


export async function renderMonitoring(
    container: HTMLElement,
    initialFilter?: MonitoringFilter
): Promise<void> {
    const [clients, registry, settings] = await Promise.all([
        storage.getAllClients(),
        kodeksStorage.getRegistry(),
        settingsService.getSettings()
    ]);

    const horizon = KodeksStorageService.RADAR_HORIZON_DAYS;
    const activeClients = clients.filter((c) => !c.isInactive);
    const byInn = new Map<string, { companyName: string; deals: Client[] }>();

    for (const c of activeClients) {
        const inn = c.originalCompanyINN?.trim();
        if (!inn || !/^\d{10,12}$/.test(inn)) continue;

        const entry = byInn.get(inn) || {
            companyName: c.originalCompanyName || c.parserCompanyName || c.name,
            deals: []
        };
        entry.deals.push(c);
        if (c.originalCompanyName) entry.companyName = c.originalCompanyName;
        byInn.set(inn, entry);
    }

    const startOfTodayMs = getStartOfTodayTimestamp();

    const rows: CompanyMonitoringRow[] = Array.from(byInn.entries()).map(([inn, info]) => {
        const record = registry[inn] || null;
        const checkedMs = record ? new Date(record.checkedAt).getTime() : 0;
        const isCheckedToday = checkedMs >= startOfTodayMs;

        const isDue =
            !record ||
            (record.state !== 'assigned_us' &&
                Boolean(record.till && isDateExpired(record.till)) &&
                !isCheckedToday);
        const daysLeft = record?.till ? getDaysUntilDate(record.till) : null;

        return {
            inn,
            companyName: record?.companyName || info.companyName,
            deals: info.deals,
            record,
            isDue,
            daysLeft
        };
    });

    const isSoonFree = (r: CompanyMonitoringRow) =>
        (r.record?.state === 'stop_list' || r.record?.state === 'assigned_other') &&
        r.daysLeft !== null &&
        r.daysLeft >= 0 &&
        r.daysLeft <= horizon;

    const isOurExpiring = (r: CompanyMonitoringRow) =>
        r.record?.state === 'assigned_us' &&
        r.daysLeft !== null &&
        r.daysLeft >= 0 &&
        r.daysLeft <= horizon;

    const soonFreeCount = rows.filter(isSoonFree).length;
    const ourExpiringCount = rows.filter(isOurExpiring).length;
    const freeCount = rows.filter((r) => r.record?.state === 'free').length;
    const otherCount = rows.filter((r) => r.record?.state === 'assigned_other').length;
    const usCount = rows.filter((r) => r.record?.state === 'assigned_us').length;
    const dueCount = rows.filter((r) => r.isDue).length;
    const stopListCount = rows.filter((r) => r.record?.state === 'stop_list').length;

    let currentFilter: MonitoringFilter = initialFilter || 'all';
    let searchQuery = '';
    let sortKey: MonitoringSortKey | null =
        currentFilter === 'soon_free' || currentFilter === 'our_expiring' ? 'till' : null;
    let sortAsc = true;
    container.innerHTML = `
        <div class="options-card options-card--wide" style="margin-bottom: 20px;">
            <div class="monitoring-header">
                <div>
                    <h2 style="margin: 0 0 4px;">Мониторинг закрепления в системе Кодекс (ТЭ)</h2>
                    <span class="settings-card-hint">
                        Проверяются все компании с ИНН (по любым воронкам). Закреплённые компании пропускаются до даты окончания (till).
                    </span>
                </div>
                <div class="monitoring-header__actions">
                    <div style="display: inline-flex; align-items: center; gap: 6px; margin-right: 4px;">
                        <label class="checkbox-label" style="font-size: 13px; margin: 0;">
                            <input type="checkbox" id="kodeksAutoSyncCheckbox" ${settings.kodeksAutoSyncEnabled ? 'checked' : ''}>
                            <span>Автопроверка в</span>
                        </label>
                        <input type="time" id="kodeksAutoSyncTimeInput" value="${escapeHtml(settings.kodeksAutoSyncTime || '13:05')}" style="padding: 2px 6px; border: 1px solid var(--border-color, #cbd5e1); border-radius: 5px; font-size: 12.5px; background: var(--bg-card, #fff); color: var(--text-main, #1e293b);">
                    </div>
                    <button type="button" id="kodeksExportExcelBtn" class="btn btn-small">
                        ${getIcon('download', 14)} Excel
                    </button>
                    <a href="${KODEKS_CONFIG.baseUrl}/monitoring" target="_blank" rel="noopener noreferrer" class="btn btn-small">
                        ${getIcon('externalLink', 14)} Портал Кодекс
                    </a>
                    <button type="button" id="kodeksRecheckFilteredBtn" class="btn btn-small" title="Принудительно перепроверить компании, выбранные текущим фильтром">
                        ${getIcon('reset', 14)} Перепроверить фильтр
                    </button>
                    <button type="button" id="kodeksRunDueBtn" class="btn btn-small btn-primary">
                        ${getIcon('statusRenewal', 14)} Проверить (${dueCount})
                    </button>
                </div>
            </div>

            <div id="kodeksProgressBox" style="display: none; padding: 10px 14px; border-radius: 8px; background: rgba(33, 150, 243, 0.08); border: 1px solid rgba(33, 150, 243, 0.25); margin-bottom: 14px; align-items: center; justify-content: space-between; gap: 12px;">
                <span id="kodeksProgressText" style="font-size: 13px; font-weight: 500;">Подготовка...</span>
                <button type="button" id="kodeksStopBtn" class="btn btn-small btn-danger">Остановить</button>
            </div>

            <div class="monitoring-toolbar">
                <div class="monitoring-pills" id="kodeksFilterPills">
                    <button type="button" class="k-pill ${currentFilter === 'all' ? 'active' : ''}" data-kfilter="all">
                        Все <span class="k-pill__count">${rows.length}</span>
                    </button>
                    <button type="button" class="k-pill k-pill--radar-warn ${currentFilter === 'soon_free' ? 'active' : ''}" data-kfilter="soon_free">
                        🔥 Скоро освободятся <span class="k-pill__count">${soonFreeCount}</span>
                    </button>
                    <button type="button" class="k-pill k-pill--radar-info ${currentFilter === 'our_expiring' ? 'active' : ''}" data-kfilter="our_expiring">
                        ⏳ Истекает бронь <span class="k-pill__count">${ourExpiringCount}</span>
                    </button>
                    <span class="monitoring-pill-divider"></span>
                    <button type="button" class="k-pill ${currentFilter === 'free' ? 'active' : ''}" data-kfilter="free">
                        Свободны <span class="k-pill__count">${freeCount}</span>
                    </button>
                    <button type="button" class="k-pill ${currentFilter === 'due' ? 'active' : ''}" data-kfilter="due">
                        К проверке <span class="k-pill__count">${dueCount}</span>
                    </button>
                    <button type="button" class="k-pill ${currentFilter === 'stop_list' ? 'active' : ''}" data-kfilter="stop_list">
                        Стоп-лист <span class="k-pill__count">${stopListCount}</span>
                    </button>
                    <button type="button" class="k-pill ${currentFilter === 'assigned_other' ? 'active' : ''}" data-kfilter="assigned_other">
                        Конкуренты <span class="k-pill__count">${otherCount}</span>
                    </button>
                    <button type="button" class="k-pill ${currentFilter === 'assigned_us' ? 'active' : ''}" data-kfilter="assigned_us">
                        Наши <span class="k-pill__count">${usCount}</span>
                    </button>
                </div>

                <div class="monitoring-search-wrap">
                    <span class="monitoring-search-wrap__icon">${getIcon('search', 14)}</span>
                    <input type="text" id="kodeksSearchInput" class="monitoring-search-wrap__input" placeholder="Поиск по компании, ИНН или дилеру...">
                </div>
            </div>

            <div class="table-wrapper">
                <table class="data-table monitoring-table">
                    <thead>
                        <tr>
                            <th data-ksort="companyName" data-label="Компания" style="cursor: pointer; user-select: none;">Компания</th>
                            <th data-ksort="inn" data-label="ИНН" style="cursor: pointer; user-select: none;">ИНН</th>
                            <th data-ksort="deals" data-label="Сделки в amoCRM" style="cursor: pointer; user-select: none;">Сделки в amoCRM</th>
                            <th data-ksort="state" data-label="Статус ТЭ (Кодекс)" style="cursor: pointer; user-select: none;">Статус ТЭ (Кодекс)</th>
                            <th data-ksort="partnerName" data-label="Дилер" style="cursor: pointer; user-select: none;">Дилер</th>
                            <th data-ksort="till" data-label="Действует до" style="cursor: pointer; user-select: none;">Действует до</th>
                            <th data-ksort="checkedAt" data-label="Проверено" style="cursor: pointer; user-select: none;">Проверено</th>
                            <th>Действия</th>
                        </tr>
                    </thead>
                    <tbody id="kodeksTableBody"></tbody>
                </table>
            </div>
        </div>
    `;

    const tbody = container.querySelector('#kodeksTableBody') as HTMLElement;
    const baseUrl = settings.baseUrl || '';

    const updateSortHeaders = () => {
        container.querySelectorAll<HTMLTableCellElement>('th[data-ksort]').forEach((th) => {
            const key = th.dataset.ksort as MonitoringSortKey;
            const baseLabel = th.dataset.label || th.textContent || '';
            th.textContent = sortKey === key ? `${baseLabel} ${sortAsc ? '▲' : '▼'}` : baseLabel;
        });
    };

    const getStateSortRank = (r: CompanyMonitoringRow): number => {
        if (!r.record) return 99;
        switch (r.record.state) {
            case 'free':
                return 1;
            case 'assigned_us':
                return 2;
            case 'stop_list':
                return 3;
            case 'assigned_other':
                return 4;
            case 'not_found':
                return 5;
            default:
                return 90;
        }
    };
    const getFilteredRows = () => {
        const q = searchQuery.toLowerCase().trim();
        const list = rows.filter((r) => {
            if (currentFilter === 'soon_free' && !isSoonFree(r)) return false;
            if (currentFilter === 'our_expiring' && !isOurExpiring(r)) return false;
            if (currentFilter === 'stop_list' && r.record?.state !== 'stop_list') return false;
            if (currentFilter === 'free' && r.record?.state !== 'free') return false;
            if (currentFilter === 'assigned_other' && r.record?.state !== 'assigned_other') return false;
            if (currentFilter === 'assigned_us' && r.record?.state !== 'assigned_us') return false;
            if (currentFilter === 'due' && !r.isDue) return false;

            if (q) {
                const hay = [r.companyName, r.inn, r.record?.partnerName, r.record?.rawText]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (sortKey !== null) {
            const dir = sortAsc ? 1 : -1;
            list.sort((a, b) => {
                switch (sortKey) {
                    case 'companyName':
                        return dir * a.companyName.localeCompare(b.companyName, 'ru');
                    case 'inn':
                        return dir * a.inn.localeCompare(b.inn);
                    case 'deals': {
                        const aName = a.deals[0]?.name || '';
                        const bName = b.deals[0]?.name || '';
                        return dir * aName.localeCompare(bName, 'ru');
                    }
                    case 'state':
                        return dir * (getStateSortRank(a) - getStateSortRank(b));
                    case 'partnerName': {
                        const aPartner = a.record?.partnerName || '';
                        const bPartner = b.record?.partnerName || '';
                        if (!aPartner && !bPartner) return 0;
                        if (!aPartner) return 1;
                        if (!bPartner) return -1;
                        return dir * aPartner.localeCompare(bPartner, 'ru');
                    }
                    case 'till': {
                        const aMs = parseEndOfDayTimestamp(a.record?.till);
                        const bMs = parseEndOfDayTimestamp(b.record?.till);
                        if (aMs === null && bMs === null) return 0;
                        if (aMs === null) return 1;
                        if (bMs === null) return -1;
                        return dir * (aMs - bMs);
                    }
                    case 'checkedAt': {
                        const aMs = a.record ? new Date(a.record.checkedAt).getTime() : null;
                        const bMs = b.record ? new Date(b.record.checkedAt).getTime() : null;
                        if (aMs === null && bMs === null) return 0;
                        if (aMs === null) return 1;
                        if (bMs === null) return -1;
                        return dir * (aMs - bMs);
                    }
                    default:
                        return 0;
                }
            });
        }
        return list;
    };

    const renderRows = () => {
        updateSortHeaders();
        const filtered = getFilteredRows();

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 24px;">Нет компаний по выбранному фильтру</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered
            .map((r) => {
                const portalUrl = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(r.inn)}`;
                const dealsLinks = r.deals
                    .map((d) => {
                        const href = d.leadId ? buildAmoEntityUrl(baseUrl, `/leads/detail/${d.leadId}`) : '#';
                        return `<a href="${href}" target="_blank" style="display: block; font-size: 12px; color: var(--primary-color, #2196f3); text-decoration: none;">${escapeHtml(d.name)}</a>`;
                    })
                    .join('');

                let statusHtml = `<span class="k-status-pill k-status-pill--muted">Не проверялось</span>`;
                if (r.record) {
                    if (r.record.state === 'free') {
                        statusHtml = `<span class="k-status-pill k-status-pill--free">✅ Свободна</span>`;
                    } else if (r.record.state === 'assigned_us') {
                        statusHtml = `<span class="k-status-pill k-status-pill--us">🛡️ Наша бронь</span>`;
                    } else if (r.record.state === 'not_found') {
                        statusHtml = `<span class="k-status-pill k-status-pill--muted">Не найдена</span>`;
                    } else if (r.record.state === 'stop_list') {
                        statusHtml = `<span class="k-status-pill k-status-pill--stop">⏳ Стоп-лист</span>`;
                    } else {
                        const isNormacs = r.record.rawText.toLowerCase().includes('normacs');
                        statusHtml = `<span class="k-status-pill k-status-pill--other">🔒 Занята${isNormacs ? ' (Норма)' : ''}</span>`;
                    }
                }

                let tillHtml = escapeHtml(r.record?.till || '—');
                if (r.record?.till && r.daysLeft !== null && r.daysLeft >= 0 && r.daysLeft <= horizon) {
                    const badgeLabel = r.daysLeft === 0 ? 'сегодня!' : `через ${r.daysLeft} дн.`;
                    const badgeBg = r.daysLeft <= 2 ? '#fee2e2' : '#fef3c7';
                    const badgeColor = r.daysLeft <= 2 ? '#991b1b' : '#92400e';
                    tillHtml += ` <span style="display: inline-block; padding: 1px 6px; border-radius: 10px; font-size: 11px; font-weight: 700; background: ${badgeBg}; color: ${badgeColor};">${badgeLabel}</span>`;
                }

                return `
                <tr>
                    <td><strong>${escapeHtml(r.companyName)}</strong></td>
                    <td style="font-family: monospace;">${escapeHtml(r.inn)}</td>
                    <td>${dealsLinks}</td>
                    <td>${statusHtml}</td>
                    <td>${escapeHtml(r.record?.partnerName || '—')}</td>
                    <td>${tillHtml}</td>
                    <td style="font-size: 12px; white-space: nowrap;">${
                    r.record
                        ? new Date(r.record.checkedAt).toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                        })
                        : '—'
                }</td>
                    <td style="white-space: nowrap;">
                        <a href="${portalUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-small" title="Открыть в Кодексе">
                            ${getIcon('externalLink', 12)}
                        </a>
                        <button type="button" class="btn btn-small kodeks-single-recheck" data-inn="${escapeHtml(r.inn)}" title="Перепроверить ИНН">
                            ${getIcon('reset', 12)}
                        </button>
                    </td>
                </tr>
            `;
            })
            .join('');

        tbody.querySelectorAll('.kodeks-single-recheck').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const btnEl = btn as HTMLButtonElement;
                const inn = btnEl.dataset.inn;
                if (!inn) return;

                btnEl.disabled = true;
                btnEl.classList.add('is-loading');

                const res = (await chrome.runtime.sendMessage({
                    action: 'kodeksCheckInn',
                    inn
                })) as { success: boolean; authRequired?: boolean; error?: string };

                if (res?.authRequired) {
                    alert('Авторизуйтесь на портале search.kodeks.ru в соседней вкладке и повторите проверку.');
                    window.open(`${KODEKS_CONFIG.baseUrl}/monitoring?query=${inn}`, '_blank');
                } else if (!res?.success) {
                    alert(`Ошибка: ${res?.error || 'Не удалось проверить ИНН'}`);
                }

                await renderMonitoring(container, currentFilter);
            });
        });
    };
    container.querySelectorAll<HTMLTableCellElement>('th[data-ksort]').forEach((th) => {
        th.addEventListener('click', () => {
            const key = th.dataset.ksort as MonitoringSortKey;
            if (sortKey === key) {
                sortAsc = !sortAsc;
            } else {
                sortKey = key;
                sortAsc = true;
            }
            renderRows();
        });
    });

    renderRows();

    container.querySelector('#kodeksExportExcelBtn')?.addEventListener('click', () => {
        const list = getFilteredRows();
        if (list.length === 0) {
            alert('Нет данных для экспорта.');
            return;
        }

        const stateLabels: Record<string, string> = {
            free: 'Свободна',
            assigned_other: 'Занята конкурентом',
            assigned_us: 'Закреплена за нами',
            stop_list: 'В стоп-листе',
            not_found: 'Не найдена'
        };

        exportToExcel(
            list,
            [
                { header: 'Компания', value: (r) => r.companyName },
                { header: 'ИНН', value: (r) => r.inn, width: 16 },
                {
                    header: 'Статус ТЭ (Кодекс)',
                    value: (r) => (r.record ? stateLabels[r.record.state] || r.record.rawText : 'Не проверялось')
                },
                { header: 'Дилер', value: (r) => r.record?.partnerName || '' },
                { header: 'Действует до', value: (r) => r.record?.till || '', width: 15 },
                {
                    header: 'Сделки в amoCRM',
                    value: (r) => r.deals.map((d) => d.name).join('; ')
                },
                {
                    header: 'Дата проверки',
                    value: (r) => (r.record ? new Date(r.record.checkedAt).toLocaleString('ru-RU') : ''),
                    width: 20
                },
                {
                    header: 'Ссылка на Кодекс',
                    value: (r) => `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(r.inn)}`
                }
            ],
            'Мониторинг Кодекс',
            'kodeks-monitoring'
        );
    });

    container.querySelectorAll('[data-kfilter]').forEach((btn) => {
        btn.addEventListener('click', () => {
            currentFilter = ((btn as HTMLElement).dataset.kfilter as MonitoringFilter) || 'all';
            if (currentFilter === 'soon_free' || currentFilter === 'our_expiring') {
                sortKey = 'till';
                sortAsc = true;
            }
            container.querySelectorAll('[data-kfilter]').forEach((b) => b.classList.toggle('active', b === btn));
            renderRows();
        });
    });

    container.querySelector('#kodeksSearchInput')?.addEventListener('input', (e) => {
        searchQuery = (e.target as HTMLInputElement).value;
        renderRows();
    });

    container.querySelector('#kodeksAutoSyncCheckbox')?.addEventListener('change', async (e) => {
        const autoEnabled = (e.target as HTMLInputElement).checked;
        await settingsService.saveSettings({ kodeksAutoSyncEnabled: autoEnabled });
    });

    const timeInput = container.querySelector('#kodeksAutoSyncTimeInput') as HTMLInputElement | null;
    if (timeInput) {
        timeInput.disabled = !settings.kodeksAutoSyncEnabled;
    }

    container.querySelector('#kodeksAutoSyncCheckbox')?.addEventListener('change', async (e) => {
        const autoEnabled = (e.target as HTMLInputElement).checked;
        if (timeInput) timeInput.disabled = !autoEnabled;
        await settingsService.saveSettings({ kodeksAutoSyncEnabled: autoEnabled });
    });


    const runBtn = container.querySelector('#kodeksRunDueBtn') as HTMLButtonElement | null;
    const recheckFilteredBtn = container.querySelector('#kodeksRecheckFilteredBtn') as HTMLButtonElement | null;
    const progressBox = container.querySelector('#kodeksProgressBox') as HTMLElement | null;
    const progressText = container.querySelector('#kodeksProgressText') as HTMLElement | null;
    const stopBtn = container.querySelector('#kodeksStopBtn') as HTMLButtonElement | null;

    const syncBatchUi = (
        batch?: { isRunning: boolean; total: number; processed: number; currentInn: string | null } | null
    ) => {
        const running = Boolean(batch?.isRunning);
        if (runBtn) runBtn.disabled = running;
        if (recheckFilteredBtn) recheckFilteredBtn.disabled = running;
        if (progressBox) progressBox.style.display = running ? 'flex' : 'none';
        if (running && batch && progressText) {
            const current = Math.min(batch.processed + 1, batch.total);
            progressText.textContent = `⏳ В фоне проверяем ИНН ${batch.currentInn || '...'} (${current} из ${batch.total})...`;
        }
    };

    const initialBatchRes = await chrome.storage.local.get(STORAGE_KEYS.kodeksBatchState);
    syncBatchUi(initialBatchRes[STORAGE_KEYS.kodeksBatchState]);

    if (monitoringStorageListener) {
        chrome.storage.onChanged.removeListener(monitoringStorageListener);
    }
    monitoringStorageListener = (changes, namespace) => {
        if (namespace !== 'local') return;
        if (changes[STORAGE_KEYS.kodeksBatchState]) {
            const nextState = changes[STORAGE_KEYS.kodeksBatchState].newValue;
            syncBatchUi(nextState);
            if (!nextState || !nextState.isRunning) {
                if (nextState?.authRequired) {
                    alert('Сессия на search.kodeks.ru не активна. Войдите на портал в новой вкладке и запустите проверку снова.');
                    window.open(`${KODEKS_CONFIG.baseUrl}/monitoring`, '_blank');
                }
                void renderMonitoring(container, currentFilter);
            }
        }
    };
    chrome.storage.onChanged.addListener(monitoringStorageListener);

    stopBtn?.addEventListener('click', () => {
        void chrome.runtime.sendMessage({ action: 'kodeksStopBatch' });
    });

    runBtn?.addEventListener('click', async () => {
        const queue = rows.filter((r) => r.isDue).map((r) => r.inn);
        if (queue.length === 0) {
            alert('Все компании с ИНН уже проверены и актуальны!');
            return;
        }
        await chrome.runtime.sendMessage({ action: 'kodeksStartBatch', inns: queue, silent: false });
    });

    recheckFilteredBtn?.addEventListener('click', async () => {
        const filteredInns = getFilteredRows().map((r) => r.inn);
        if (filteredInns.length === 0) {
            alert('В текущем фильтре нет компаний для перепроверки.');
            return;
        }
        if (
            !confirm(
                `Принудительно перепроверить ${filteredInns.length} компаний из текущего списка?\n\nПроверка пойдёт в фоне — вкладку можно не держать открытой.`
            )
        ) {
            return;
        }
        await chrome.runtime.sendMessage({ action: 'kodeksStartBatch', inns: filteredInns, silent: false });
    });
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
