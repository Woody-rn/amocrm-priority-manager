import type { KodeksCheckResult, KodeksAssignState, KodeksBatchState } from '../../shared/types';
import { KODEKS_CONFIG, STORAGE_KEYS } from '../../shared/constants';
import { KodeksStorageService } from '../../shared/kodeks-storage.service';

export interface KodeksCheckSingleMessage {
    action: 'kodeksCheckInn';
    inn: string;
}

export interface KodeksCheckResponse {
    success: boolean;
    result?: KodeksCheckResult;
    authRequired?: boolean;
    error?: string;
}

interface KodeksFullInfoDto {
    shortName?: string;
    fullName?: string;
    inn?: string;
    searchInstance?: string;
    offices?: Array<{
        partnerName?: string | null;
        status?: string | null;
        assignmentDateTo?: string | null;
    }>;
    status?: {
        description?: {
            from?: string | null;
            till?: string | null;
            partnerName?: string | null;
            color?: string;
            data?: string;
        };
        instances?: {
            status?: string;
            trademark?: string;
        };
    };
}

const kodeksStorage = new KodeksStorageService();

function decodeHtmlEntities(str: string): string {
    return str
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, '\'')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
}

function extractFullInfoCards(html: string): KodeksFullInfoDto[] {
    const cards: KodeksFullInfoDto[] = [];
    const regex = /name=["']full_info["']\s+value=["']([^"']+)["']/gi;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(html)) !== null) {
        try {
            const decoded = decodeHtmlEntities(match[1]);
            const parsed = JSON.parse(decoded) as KodeksFullInfoDto;
            cards.push(parsed);
        } catch {
            // Пропускаем невалидный блок
        }
    }

    return cards;
}

async function openKodeksMonitoringTab(inn?: string): Promise<void> {
    const targetUrl = inn
        ? `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(inn)}`
        : `${KODEKS_CONFIG.baseUrl}/monitoring`;

    try {
        const existingTabs = await chrome.tabs.query({ url: `${KODEKS_CONFIG.baseUrl}/*` });
        if (existingTabs.length > 0 && existingTabs[0].id !== undefined) {
            await chrome.tabs.update(existingTabs[0].id, { active: true, url: targetUrl });
            return;
        }
        await chrome.tabs.create({ url: targetUrl });
    } catch {
        // Игнорируем сбой открытия вкладки
    }
}
export async function handleKodeksCheckInn(inn: string): Promise<KodeksCheckResponse> {
    const cleanInn = inn.trim();
    if (!cleanInn) {
        return { success: false, error: 'ИНН не указан.' };
    }

    const url = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(cleanInn)}`;
    let res: Response;
    try {
        res = await fetch(url, {
            method: 'GET',
            credentials: 'include',
            headers: {
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }
        });
    } catch {
        await openKodeksMonitoringTab(cleanInn);
        return {
            success: false,
            authRequired: true,
            error: 'Требуется вход на search.kodeks.ru'
        };
    }

    if (res.status === 401 || res.status === 403 || (res.url && !res.url.includes('/monitoring'))) {
        await openKodeksMonitoringTab(cleanInn);
        return {
            success: false,
            authRequired: true,
            error: 'Требуется вход на search.kodeks.ru'
        };
    }

    if (!res.ok) {
        return { success: false, error: `Ошибка портала Кодекс (HTTP ${res.status}) по адресу: ${url}` };
    }

    const html = await res.text();

    // Проверяем, авторизован ли пользователь на портале (есть ли форма поиска)
    if (!html.includes('simple-search-form') && !html.includes('side-menu')) {
        await openKodeksMonitoringTab(cleanInn);
        return {
            success: false,
            authRequired: true,
            error: 'Требуется вход на search.kodeks.ru'
        };
    }

    const cards = extractFullInfoCards(html);
    const nowIso = new Date().toISOString();

    if (cards.length === 0) {
        const notFoundResult: KodeksCheckResult = {
            inn: cleanInn,
            state: 'not_found',
            companyName: null,
            partnerName: null,
            till: null,
            rawText: 'Организация не найдена в ЕГРЮЛ и базах Кодекс',
            checkedAt: nowIso
        };
        await kodeksStorage.saveResult(notFoundResult);
        return { success: true, result: notFoundResult };
    }

    const seldonCard = cards.find((c) => c.searchInstance === 'seldon') || cards[0];
    const kodeksCards = cards.filter((c) => c.searchInstance === 'kodeks');
    const normacsCards = cards.filter((c) => c.searchInstance === 'normacs');

    // Приоритет: карточка с нашим дилером -> карточка с любым дилером/датой/красным статусом -> первая карточка Кодекса
    const kodeksCard =
        kodeksCards.find((c) => {
            const p =
                c.status?.description?.partnerName ||
                (c.offices || []).find((o) => o.partnerName)?.partnerName ||
                '';
            return p.toLowerCase().includes(KODEKS_CONFIG.ourCompanyKeyword);
        }) ||
        kodeksCards.find(
            (c) =>
                Boolean(c.status?.description?.partnerName) ||
                Boolean(c.status?.description?.till) ||
                c.status?.description?.color === 'red' ||
                c.status?.instances?.status === 'Действующий' ||
                (c.offices || []).some((o) => Boolean(o.partnerName || o.assignmentDateTo))
        ) ||
        kodeksCards[0];

    const companyName =
        seldonCard?.shortName ||
        kodeksCard?.shortName ||
        seldonCard?.fullName ||
        kodeksCard?.fullName ||
        normacsCards[0]?.fullName ||
        null;

    const descSeldon = seldonCard?.status?.description;
    const descKodeks = kodeksCard?.status?.description;

    const officeWithPartner = [kodeksCard, ...kodeksCards]
        .filter((c): c is KodeksFullInfoDto => Boolean(c))
        .flatMap((c) => c.offices || [])
        .find((o) => Boolean(o.partnerName || o.assignmentDateTo));

    const partnerName =
        (
            descKodeks?.partnerName ||
            descSeldon?.partnerName ||
            officeWithPartner?.partnerName ||
            ''
        ).trim() || null;

    const till =
        (
            descKodeks?.till ||
            descSeldon?.till ||
            officeWithPartner?.assignmentDateTo ||
            ''
        ).trim() || null;

    // Проверяем признаки стоп-листа (по всем карточкам ТЭ и NormaCS)
    const isStopList = [seldonCard, ...kodeksCards, ...normacsCards].some(
        (c) =>
            c?.status?.description?.data?.toLowerCase().includes('стоп-лист') ||
            c?.status?.instances?.status?.toLowerCase().includes('стоп-лист') ||
            (c?.offices || []).some((o) => o.status?.toLowerCase().includes('стоп-лист'))
    );

    // Проверяем закрепление или действующий статус по NormaCS
    const activeNormacsCard = normacsCards.find(
        (c) =>
            c.status?.description?.color === 'red' ||
            Boolean(c.status?.description?.data)
    );
    const normacsRawStatus =
        activeNormacsCard?.status?.description?.data ||
        (seldonCard?.status?.instances?.trademark === 'NormaCS'
            ? seldonCard.status.instances.status
            : '') ||
        '';

    const hasNormacs = Boolean(activeNormacsCard || normacsRawStatus);
    const kodeksData = (descKodeks?.data || '').trim();

    let rawText: string;
    if (hasNormacs) {
        if (kodeksData && kodeksData.toLowerCase() !== 'недействующий') {
            rawText = kodeksData.toLowerCase().includes('normacs')
                ? kodeksData
                : `${kodeksData} [NormaCS]`;
        } else {
            rawText = normacsRawStatus || 'Закреплен [NormaCS]';
        }
    } else {
        rawText = (
            kodeksData ||
            descSeldon?.data ||
            kodeksCard?.status?.instances?.status ||
            ''
        ).trim();
    }

    let state: KodeksAssignState = 'free';

    if (partnerName && partnerName.toLowerCase().includes(KODEKS_CONFIG.ourCompanyKeyword)) {
        state = 'assigned_us';
    } else if (isStopList) {
        state = 'stop_list';
    } else if (
        partnerName ||
        descSeldon?.color === 'red' ||
        kodeksCard?.status?.instances?.status === 'Действующий' ||
        Boolean(activeNormacsCard)
    ) {
        state = 'assigned_other';
    } else if (descSeldon?.color === 'green') {
        state = 'free';
    }


    const result: KodeksCheckResult = {
        inn: cleanInn,
        state,
        companyName,
        partnerName,
        till,
        rawText:
            rawText ||
            (state === 'stop_list'
                ? 'В стоп-листе'
                : state === 'free'
                    ? 'Доступна для закрепления'
                    : 'Закреплена'),
        checkedAt: nowIso
    };

    await kodeksStorage.saveResult(result);
    return { success: true, result };
}

let isBatchActive = false;
let batchStopRequested = false;

async function setBatchState(state: KodeksBatchState | null): Promise<void> {
    if (!state) {
        await chrome.storage.local.remove(STORAGE_KEYS.kodeksBatchState);
    } else {
        await chrome.storage.local.set({ [STORAGE_KEYS.kodeksBatchState]: state });
    }
}

export async function stopKodeksBatch(): Promise<{ success: boolean }> {
    batchStopRequested = true;
    return { success: true };
}

export async function startKodeksBatch(
    rawInns: string[],
    silent = false
): Promise<{ success: boolean; alreadyRunning?: boolean; total?: number }> {
    if (isBatchActive) {
        return { success: true, alreadyRunning: true };
    }

    const queue = Array.from(
        new Set(rawInns.map((s) => s.trim()).filter((s) => /^\d{10,12}$/.test(s)))
    );

    if (queue.length === 0) {
        return { success: true, total: 0 };
    }

    isBatchActive = true;
    batchStopRequested = false;

    void (async () => {
        let processed = 0;
        let lastError: string | null = null;
        let authRequired = false;

        try {
            for (let i = 0; i < queue.length; i++) {
                if (batchStopRequested) break;

                const inn = queue[i];
                if (!silent) {
                    await setBatchState({
                        isRunning: true,
                        total: queue.length,
                        processed,
                        currentInn: inn,
                        error: null,
                        silent
                    });
                }

                const res = await handleKodeksCheckInn(inn);
                if (res.authRequired) {
                    authRequired = true;
                    lastError = 'Требуется вход на search.kodeks.ru';
                    break;
                }

                processed++;

                if (i + 1 < queue.length && !batchStopRequested) {
                    await new Promise((r) => setTimeout(r, KODEKS_CONFIG.requestDelayMs));
                }
            }
        } finally {
            isBatchActive = false;
            const wasStopped = batchStopRequested;
            batchStopRequested = false;

            await setBatchState({
                isRunning: false,
                total: queue.length,
                processed,
                currentInn: null,
                error: wasStopped ? 'Остановлено пользователем' : lastError,
                authRequired,
                silent
            });

            const clearDelayMs = authRequired ? 12000 : 6000;
            setTimeout(() => {
                if (!isBatchActive) void setBatchState(null);
            }, clearDelayMs);
        }
    })();

    return { success: true, total: queue.length };
}
