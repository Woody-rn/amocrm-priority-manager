import type { FsaCheckResult } from '../shared/types';
import { getIcon } from '../shared/icons';

const WIDGET_ID = 'amo-fsa-ral-widget';
const FSA_LIST_URL =
    'https://' + 'pub.fsa.gov.ru' + '/ral';

let lastCheckedInn = '';

export function clearFsaWidget(): void {
    lastCheckedInn = '';
    document.getElementById(WIDGET_ID)?.remove();
}

export async function renderFsaWidgetForInn(
    rawInn: string | null | undefined,
    force = false
): Promise<void> {
    const inn = (rawInn || '').trim();
    if (!/^\d{10,12}$/.test(inn)) {
        clearFsaWidget();
        return;
    }

    if (!force && lastCheckedInn === inn && document.getElementById(WIDGET_ID)) {
        return;
    }
    lastCheckedInn = inn;

    const host = findWidgetsContainer();
    if (!host) return;

    renderCard(host, inn, null, true);

    try {
        const res = (await chrome.runtime.sendMessage({
            action: 'fsaCheckInn',
            inn,
            force
        })) as { success: boolean; result?: FsaCheckResult; error?: string } | undefined;

        if (lastCheckedInn !== inn) return;

        if (res?.success && res.result) {
            renderCard(host, inn, res.result, false);
        } else {
            renderError(host, inn, res?.error || 'Не удалось получить данные из реестра ФСА');
        }
    } catch (err) {
        if (lastCheckedInn === inn) {
            renderError(host, inn, (err as Error).message);
        }
    }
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

        const noprizEl = document.getElementById('amo-nopriz-sro-widget');
        const nostroyEl = document.getElementById('amo-nostroy-sro-widget');
        const kodeksEl = document.getElementById('amo-kodeks-sro-widget');

        if (noprizEl) {
            noprizEl.insertAdjacentElement('afterend', el);
        } else if (nostroyEl) {
            nostroyEl.insertAdjacentElement('afterend', el);
        } else if (kodeksEl) {
            kodeksEl.insertAdjacentElement('afterend', el);
        } else {
            host.prepend(el);
        }
    }
    return el;
}

function formatTypeLabel(rawType: string): string {
    const upper = rawType.toUpperCase();
    if (upper === 'ИЛ') return 'Испытательная лаборатория (ИЛ)';
    if (upper === 'ОС') return 'Орган по сертификации (ОС)';
    return rawType;
}

function renderCard(
    host: HTMLElement,
    inn: string,
    result: FsaCheckResult | null,
    loading: boolean
): void {
    const el = ensureWidgetElement(host);

    if (loading || !result) {
        el.innerHTML = `
            <div class="amo-nostroy-widget__header">
                <span class="amo-nostroy-widget__title">РОСАККРЕДИТАЦИЯ (ФСА)</span>
                <span class="amo-nostroy-widget__spinner">${getIcon('loading', 13)}</span>
            </div>
            <div class="amo-nostroy-widget__muted">Проверяем ИНН ${escapeHtml(inn)}...</div>
        `;
        return;
    }

    const portalUrl = result.recordId
        ? 'https://' + 'pub.fsa.gov.ru' + '/ral/view/' + result.recordId + '/applicant'
        : FSA_LIST_URL;

    const typeShort = result.typeLabel ? ` (${escapeHtml(result.typeLabel)})` : '';
    let statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--muted">Нет аккредитации ФСА</span>`;
    if (result.state === 'active') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--active">✅ Аккредитована${typeShort}</span>`;
    } else if (result.state === 'suspended') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--excluded">⏸️ Приостановлена${typeShort}</span>`;
    } else if (result.state === 'terminated') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--excluded">⚠️ Прекращена${typeShort}</span>`;
    }

    const hasDetails =
        result.state !== 'not_found' &&
        Boolean(result.labName || result.regNumber || result.regDate || result.scopeDescription);

    const detailsHtml = hasDetails
        ? `
            <div class="amo-nostroy-widget__details" style="display: none;">
                ${result.typeLabel ? `<div class="amo-nostroy-widget__row"><strong>Тип:</strong> ${escapeHtml(formatTypeLabel(result.typeLabel))}</div>` : ''}
                ${result.regNumber ? `<div class="amo-nostroy-widget__row"><strong>Номер:</strong> ${escapeHtml(result.regNumber)}</div>` : ''}
                ${result.labName ? `<div class="amo-nostroy-widget__row"><strong>Название:</strong> ${escapeHtml(result.labName)}</div>` : ''}
                ${result.regDate ? `<div class="amo-nostroy-widget__row"><strong>Дата регистрации:</strong> ${escapeHtml(result.regDate)}</div>` : ''}
                ${result.scopeDescription ? `<div class="amo-nostroy-widget__row"><strong>Область:</strong> ${escapeHtml(result.scopeDescription)}</div>` : ''}
            </div>
        `
        : '';

    const toggleBtnHtml = hasDetails
        ? `<button type="button" class="amo-nostroy-widget__toggle" aria-expanded="false">Подробнее ▾</button>`
        : '';

    const checkedDate = new Date(result.checkedAt).toLocaleDateString('ru-RU');
    const linkTitle = result.recordId
        ? 'Открыть карточку в реестре Росаккредитации'
        : 'Открыть реестр ФСА (ИНН скопируется в буфер обмена)';

    el.innerHTML = `
        <div class="amo-nostroy-widget__header">
            <span class="amo-nostroy-widget__title">ФСА · ИНН ${escapeHtml(inn)}</span>
            <button type="button" class="amo-nostroy-widget__refresh" title="Перепроверить в реестре ФСА">
                ${getIcon('reset', 13)}
            </button>
        </div>
        <div class="amo-nostroy-widget__status-row">
            ${statusBadge}
            ${toggleBtnHtml}
        </div>
        ${detailsHtml}
        <div class="amo-nostroy-widget__footer">
            <span class="amo-nostroy-widget__date">Проверено: ${checkedDate}</span>
            <a href="${portalUrl}" target="_blank" rel="noopener noreferrer" class="amo-nostroy-widget__link" title="${linkTitle}">
                ${getIcon('externalLink', 13)}
            </a>
        </div>
    `;

    const toggleBtn = el.querySelector<HTMLButtonElement>('.amo-nostroy-widget__toggle');
    const detailsBox = el.querySelector<HTMLElement>('.amo-nostroy-widget__details');
    toggleBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!detailsBox) return;
        const isOpen = detailsBox.style.display !== 'none';
        detailsBox.style.display = isOpen ? 'none' : 'flex';
        toggleBtn.setAttribute('aria-expanded', String(!isOpen));
        toggleBtn.textContent = isOpen ? 'Подробнее ▾' : 'Свернуть ▴';
    });

    el.querySelector('.amo-nostroy-widget__refresh')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void renderFsaWidgetForInn(inn, true);
    });

    el.querySelector('.amo-nostroy-widget__link')?.addEventListener('click', () => {
        void navigator.clipboard.writeText(inn).catch(() => {});
    });
}

function renderError(host: HTMLElement, inn: string, errorText: string): void {
    const el = ensureWidgetElement(host);
    el.innerHTML = `
        <div class="amo-nostroy-widget__header">
            <span class="amo-nostroy-widget__title">ФСА · ИНН ${escapeHtml(inn)}</span>
            <button type="button" class="amo-nostroy-widget__refresh" title="Повторить проверку">
                ${getIcon('reset', 13)}
            </button>
        </div>
        <div class="amo-nostroy-widget__error">${escapeHtml(errorText)}</div>
    `;

    el.querySelector('.amo-nostroy-widget__refresh')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void renderFsaWidgetForInn(inn, true);
    });
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
