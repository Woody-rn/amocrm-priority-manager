import type { KodeksCheckResult, KodeksRegistryMap } from '../shared/types';
import { KODEKS_CONFIG } from '../shared/constants';
import { getIcon } from '../shared/icons';

const WIDGET_ID = 'amo-kodeks-sro-widget';

export function clearKodeksWidget(): void {
    document.getElementById(WIDGET_ID)?.remove();
}

export function renderKodeksWidgetForInn(
    rawInn: string | null | undefined,
    registry: KodeksRegistryMap
): void {
    const inn = (rawInn || '').trim();
    if (!/^\d{10,12}$/.test(inn)) {
        clearKodeksWidget();
        return;
    }

    const host = findWidgetsContainer();
    if (!host) return;

    const record: KodeksCheckResult | undefined = registry[inn];
    renderCard(host, inn, record, false);
}

function findWidgetsContainer(): HTMLElement | null {
    return (
        document.querySelector<HTMLElement>('.card-widgets__body') ||
        document.querySelector<HTMLElement>('.card-widgets') ||
        document.querySelector<HTMLElement>('#card_widgets')
    );
}

function ensureWidgetElement(host: HTMLElement): HTMLElement {
    let el = document.getElementById(WIDGET_ID);
    if (!el) {
        el = document.createElement('div');
        el.id = WIDGET_ID;
        el.className = 'amo-nostroy-widget';
        host.prepend(el);
    }
    return el;
}

function renderCard(
    host: HTMLElement,
    inn: string,
    record: KodeksCheckResult | undefined,
    loading: boolean
): void {
    const el = ensureWidgetElement(host);
    const portalUrl = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(inn)}`;

    const runCheck = async () => {
        if (el.dataset.loading === '1') return;
        el.dataset.loading = '1';
        renderCard(host, inn, record, true);

        try {
            const res = (await chrome.runtime.sendMessage({
                action: 'kodeksCheckInn',
                inn
            })) as {
                success: boolean;
                result?: KodeksCheckResult;
                authRequired?: boolean;
                error?: string;
            } | undefined;

            delete el.dataset.loading;

            if (!res) {
                renderError(host, inn, record, 'Нет ответа от фонового скрипта. Обновите расширение.');
                return;
            }

            if (res.authRequired) {
                renderError(host, inn, record, 'Требуется авторизация на search.kodeks.ru');
                window.open(portalUrl, '_blank', 'noopener,noreferrer');
                return;
            }

            if (res.success && res.result) {
                renderCard(host, inn, res.result, false);
                return;
            }

            renderError(host, inn, record, res.error || 'Не удалось проверить ИНН в Кодексе');
        } catch (err) {
            delete el.dataset.loading;
            renderError(host, inn, record, `Ошибка связи: ${(err as Error).message}`);
        }
    };

    if (loading) {
        el.innerHTML = `
            <div class="amo-nostroy-widget__header">
                <span class="amo-nostroy-widget__title">КОДЕКС (ТЭ) · ИНН ${escapeHtml(inn)}</span>
                <span class="amo-nostroy-widget__spinner">${getIcon('loading', 13)}</span>
            </div>
            <div class="amo-nostroy-widget__muted">Проверяем закрепление на search.kodeks.ru...</div>
        `;
        return;
    }

    if (!record) {
        el.innerHTML = `
            <div class="amo-nostroy-widget__header">
                <span class="amo-nostroy-widget__title">КОДЕКС (ТЭ) · ИНН ${escapeHtml(inn)}</span>
                <button type="button" class="amo-nostroy-widget__refresh" title="Проверить закрепление ИНН ${escapeHtml(inn)}">
                    ${getIcon('search', 13)}
                </button>
            </div>
            <div>
                <button type="button" class="amo-nostroy-pill amo-nostroy-pill--muted amo-kodeks-check-trigger" style="cursor: pointer;">
                    ${getIcon('search', 12)} <span>Проверить в Кодексе</span>
                </button>
            </div>
            <div class="amo-nostroy-widget__footer">
                <span class="amo-nostroy-widget__date">Ещё не проверялось</span>
                <a href="${portalUrl}" target="_blank" rel="noopener noreferrer" class="amo-nostroy-widget__link" title="Открыть на портале Кодекс">
                    ${getIcon('externalLink', 13)}
                </a>
            </div>
        `;

        el.querySelector('.amo-kodeks-check-trigger')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void runCheck();
        });
        el.querySelector('.amo-nostroy-widget__refresh')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void runCheck();
        });
        return;
    }

    const normacsTag = record.rawText.toLowerCase().includes('normacs') ? ' (Норма)' : '';
    let statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--muted">Не найден в Кодексе</span>`;

    if (record.state === 'free') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--active">✅ Свободен</span>`;
    } else if (record.state === 'assigned_us') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--us">🛡️ Наш клиент${escapeHtml(normacsTag)}</span>`;
    } else if (record.state === 'stop_list') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--excluded">⏳ В стоп-листе</span>`;
    } else if (record.state === 'assigned_other') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--danger">🔒 Занят${escapeHtml(normacsTag)}</span>`;
    }

    const detailsHtml =
        record.partnerName || record.till
            ? `
            <div class="amo-nostroy-widget__details">
                ${record.partnerName ? `<div class="amo-nostroy-widget__row"><strong>Дилер:</strong> ${escapeHtml(record.partnerName)}</div>` : ''}
                ${record.till ? `<div class="amo-nostroy-widget__row"><strong>Действует до:</strong> ${escapeHtml(record.till)}</div>` : ''}
            </div>
        `
            : '';

    const checkedDate = new Date(record.checkedAt).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    el.innerHTML = `
        <div class="amo-nostroy-widget__header">
            <span class="amo-nostroy-widget__title">КОДЕКС (ТЭ) · ИНН ${escapeHtml(inn)}</span>
            <button type="button" class="amo-nostroy-widget__refresh" title="Перепроверить статус в Кодексе сейчас">
                ${getIcon('reset', 13)}
            </button>
        </div>
        <div class="amo-nostroy-widget__status">${statusBadge}</div>
        ${detailsHtml}
        <div class="amo-nostroy-widget__footer">
            <span class="amo-nostroy-widget__date">Проверено: ${checkedDate}</span>
            <a href="${portalUrl}" target="_blank" rel="noopener noreferrer" class="amo-nostroy-widget__link" title="Открыть на портале Кодекс">
                ${getIcon('externalLink', 13)}
            </a>
        </div>
    `;

    el.querySelector('.amo-nostroy-widget__refresh')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runCheck();
    });
}

function renderError(
    host: HTMLElement,
    inn: string,
    record: KodeksCheckResult | undefined,
    errorText: string
): void {
    const el = ensureWidgetElement(host);
    el.innerHTML = `
        <div class="amo-nostroy-widget__header">
            <span class="amo-nostroy-widget__title">КОДЕКС (ТЭ) · ИНН ${escapeHtml(inn)}</span>
            <button type="button" class="amo-nostroy-widget__refresh" title="Повторить проверку">
                ${getIcon('reset', 13)}
            </button>
        </div>
        <div class="amo-nostroy-widget__error">${escapeHtml(errorText)}</div>
    `;

    el.querySelector('.amo-nostroy-widget__refresh')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        renderCard(host, inn, record, false);
    });
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}