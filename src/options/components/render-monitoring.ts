import type { Client, KodeksCheckResult } from '../../shared/types';
import { StorageService } from '../../shared/storage';
import { SettingsService } from '../../shared/settings';
import { KodeksStorageService } from '../../shared/kodeks-storage.service';
import { KODEKS_CONFIG, STORAGE_KEYS } from '../../shared/constants';
import { getIcon } from '../../shared/icons';
import { exportToExcel } from '../../shared/utils/excel-export';

export type MonitoringFilter =
    | 'all'
    | 'soon_free'
    | 'our_expiring'
    | 'free'
    | 'due'
    | 'stop_list'
    | 'assigned_other'
    | 'assigned_us';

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

    const oneDayMs = 24 * 60 * 60 * 1000;

    const rows: CompanyMonitoringRow[] = Array.from(byInn.entries()).map(([inn, info]) => {
        const record = registry[inn] || null;
        const checkedAgeMs = record ? Date.now() - new Date(record.checkedAt).getTime() : Infinity;
        const isDue =
            !record ||
            (record.state !== 'assigned_us' &&
                Boolean(record.till && kodeksStorage.isTillExpired(record.till)) &&
                checkedAgeMs >= oneDayMs);
        const daysLeft = record?.till ? kodeksStorage.getDaysUntilTill(record.till) : null;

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
                    <label class="checkbox-label" style="margin-right: 4px; font-size: 13px;">
                        <input type="checkbox" id="kodeksAutoSyncCheckbox" ${settings.kodeksAutoSyncEnabled ? 'checked' : ''}>
                        <span>Автопроверка раз в день</span>
                    </label>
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
                            <th>Компания</th>
                            <th>ИНН</th>
                            <th>Сделки в amoCRM</th>
                            <th>Статус ТЭ (Кодекс)</th>
                            <th>Дилер</th>
                            <th>Действует до</th>
                            <th>Проверено</th>
                            <th>Действия</th>
                        </tr>
                    </thead>
                    <tbody id="kodeksTableBody"></tbody>
                </table>
            </div>
        </div>
    `;

    const tbody = container.querySelector('#kodeksTableBody') as HTMLElement;
    const baseUrl = (settings.baseUrl || '').replace(/\/+$/, '');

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

        if (currentFilter === 'soon_free' || currentFilter === 'our_expiring') {
            list.sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
        }

        return list;
    };

    const renderRows = () => {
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
                        const href = d.leadId ? `${baseUrl}/leads/detail/${d.leadId}` : '#';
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
                        <td style="font-family: monospace;">${r.inn}</td>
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
                            <button type="button" class="btn btn-small kodeks-single-recheck" data-inn="${r.inn}" title="Перепроверить ИНН">
                                ${getIcon('reset', 12)}
                            </button>
                        </td>
                    </tr>
                `;
            })
            .join('');

        tbody.querySelectorAll('.kodeks-single-recheck').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const inn = (btn as HTMLButtonElement).dataset.inn;
                if (!inn) return;
                (btn as HTMLButtonElement).disabled = true;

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
