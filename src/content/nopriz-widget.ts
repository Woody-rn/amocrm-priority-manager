import type { NoprizCheckResult } from '../shared/types';
import { getIcon } from '../shared/icons';

const WIDGET_ID = 'amo-nopriz-sro-widget';
const NOPRIZ_LIST_URL =
    'https://' + 'www.nopriz.ru' + '/nreesters/elektronnyy-reestr/';

let lastCheckedInn = '';

export function clearNoprizWidget(): void {
    lastCheckedInn = '';
    document.getElementById(WIDGET_ID)?.remove();
}

export async function renderNoprizWidgetForInn(
    rawInn: string | null | undefined,
    force = false
): Promise<void> {
    const inn = (rawInn || '').trim();
    if (!/^\d{10,12}$/.test(inn)) {
        clearNoprizWidget();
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
            action: 'noprizCheckInn',
            inn,
            force
        })) as { success: boolean; result?: NoprizCheckResult; error?: string } | undefined;

        if (lastCheckedInn !== inn) return;

        if (res?.success && res.result) {
            renderCard(host, inn, res.result, false);
        } else {
            renderError(host, inn, res?.error || 'Не удалось получить данные из реестра НОПРИЗ');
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

        const nostroyEl = document.getElementById('amo-nostroy-sro-widget');
        if (nostroyEl) {
            nostroyEl.insertAdjacentElement('afterend', el);
        } else {
            host.prepend(el);
        }
    }
    return el;
}

function getProfileLabel(regNumber: string): string {
    const upper = regNumber.toUpperCase();
    if (upper.startsWith('СРО-П-')) return 'Проектирование';
    if (upper.startsWith('СРО-И-')) return 'Инженерные изыскания';
    return '';
}

function renderCard(
    host: HTMLElement,
    inn: string,
    result: NoprizCheckResult | null,
    loading: boolean
): void {
    const el = ensureWidgetElement(host);

    if (loading || !result) {
        el.innerHTML = `
            <div class="amo-nostroy-widget__header">
                <span class="amo-nostroy-widget__title">СРО НОПРИЗ</span>
                <span class="amo-nostroy-widget__spinner">${getIcon('loading', 13)}</span>
            </div>
            <div class="amo-nostroy-widget__muted">Проверяем ИНН ${escapeHtml(inn)}...</div>
        `;
        return;
    }

    const portalUrl = result.memberId
        ? 'https://' + 'reestr.nopriz.ru/member/' + result.memberId
        : NOPRIZ_LIST_URL;

    let statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--muted">Не состоит в НОПРИЗ</span>`;
    if (result.state === 'active') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--active">✅ Действующий член СРО</span>`;
    } else if (result.state === 'excluded') {
        statusBadge = `<span class="amo-nostroy-pill amo-nostroy-pill--excluded">⚠️ Исключён из СРО</span>`;
    }

    const profileLabel = getProfileLabel(result.sroRegNumber);
    const hasDetails =
        result.state !== 'not_found' &&
        Boolean(profileLabel || result.sroName || result.regDate || result.exclusionDate || result.director);

    const excludedLineHtml =
        result.state === 'excluded' && result.exclusionDate
            ? `<div class="amo-nostroy-widget__excluded-date">Дата исключения: <strong>${escapeHtml(result.exclusionDate)}</strong></div>`
            : '';

    const detailsHtml = hasDetails
        ? `
            <div class="amo-nostroy-widget__details" style="display: none;">
                ${profileLabel ? `<div class="amo-nostroy-widget__row"><strong>Профиль:</strong> ${escapeHtml(profileLabel)}</div>` : ''}
                ${result.sroName ? `<div class="amo-nostroy-widget__row"><strong>СРО:</strong> ${escapeHtml(result.sroName)}${result.sroRegNumber ? ` (${escapeHtml(result.sroRegNumber)})` : ''}</div>` : ''}
                ${result.regDate ? `<div class="amo-nostroy-widget__row"><strong>В реестре с:</strong> ${escapeHtml(result.regDate)}</div>` : ''}
                ${result.state === 'excluded' && result.exclusionDate ? `<div class="amo-nostroy-widget__row"><strong>Исключён:</strong> ${escapeHtml(result.exclusionDate)}</div>` : ''}
                ${result.director ? `<div class="amo-nostroy-widget__row"><strong>Руководитель:</strong> ${escapeHtml(result.director)}</div>` : ''}
            </div>
        `
        : '';

    const toggleBtnHtml = hasDetails
        ? `<button type="button" class="amo-nostroy-widget__toggle" aria-expanded="false">Подробнее ▾</button>`
        : '';

    const checkedDate = new Date(result.checkedAt).toLocaleDateString('ru-RU');
    const linkTitle = result.memberId
        ? 'Открыть карточку в реестре НОПРИЗ'
        : 'Открыть реестр (ИНН скопируется в буфер обмена)';

    el.innerHTML = `
        <div class="amo-nostroy-widget__header">
            <span class="amo-nostroy-widget__title">СРО НОПРИЗ · ИНН ${escapeHtml(inn)}</span>
            <button type="button" class="amo-nostroy-widget__refresh" title="Перепроверить в реестре НОПРИЗ">
                ${getIcon('reset', 13)}
            </button>
        </div>
        <div class="amo-nostroy-widget__status-row">
            ${statusBadge}
            ${toggleBtnHtml}
        </div>
        ${excludedLineHtml}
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
        void renderNoprizWidgetForInn(inn, true);
    });

    el.querySelector('.amo-nostroy-widget__link')?.addEventListener('click', () => {
        void navigator.clipboard.writeText(inn).catch(() => {});
    });
}

function renderError(host: HTMLElement, inn: string, errorText: string): void {
    const el = ensureWidgetElement(host);
    el.innerHTML = `
        <div class="amo-nostroy-widget__header">
            <span class="amo-nostroy-widget__title">СРО НОПРИЗ · ИНН ${escapeHtml(inn)}</span>
            <button type="button" class="amo-nostroy-widget__refresh" title="Повторить проверку">
                ${getIcon('reset', 13)}
            </button>
        </div>
        <div class="amo-nostroy-widget__error">${escapeHtml(errorText)}</div>
    `;

    el.querySelector('.amo-nostroy-widget__refresh')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void renderNoprizWidgetForInn(inn, true);
    });
}

function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
