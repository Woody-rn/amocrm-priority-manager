import type { KodeksCheckResult, KodeksAssignState } from '../../shared/types';
import { KODEKS_CONFIG } from '../../shared/constants';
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
        .replace(/&#039;/g, "'")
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

export async function handleKodeksCheckInn(inn: string): Promise<KodeksCheckResponse> {
    const cleanInn = inn.trim();
    if (!cleanInn) {
        return { success: false, error: 'ИНН не указан.' };
    }

    const url = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(cleanInn)}`;
    const res = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: {
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
    });

    if (!res.ok) {
        return { success: false, error: `Ошибка портала Кодекс (HTTP ${res.status}) по адресу: ${url}` };
    }

    const html = await res.text();

    // Проверяем, авторизован ли пользователь на портале (есть ли форма поиска)
    if (!html.includes('simple-search-form') && !html.includes('side-menu')) {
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
    const kodeksCard = cards.find((c) => c.searchInstance === 'kodeks');

    const companyName =
        kodeksCard?.shortName ||
        seldonCard?.shortName ||
        kodeksCard?.fullName ||
        seldonCard?.fullName ||
        null;

    // Собираем сведения о дилере и дате till из обеих карточек (только основной статус ТЭ)
    const descSeldon = seldonCard?.status?.description;
    const descKodeks = kodeksCard?.status?.description;

    const officeWithPartner = (kodeksCard?.offices || []).find((o) => o.partnerName);
    const partnerName =
        (descKodeks?.partnerName || descSeldon?.partnerName || officeWithPartner?.partnerName || '')
            .trim() || null;

    const till =
        (descKodeks?.till || descSeldon?.till || officeWithPartner?.assignmentDateTo || '')
            .trim() || null;

    const rawText = (
        descSeldon?.data ||
        descKodeks?.data ||
        kodeksCard?.status?.instances?.status ||
        ''
    ).trim();

    let state: KodeksAssignState = 'free';

    if (partnerName && partnerName.toLowerCase().includes(KODEKS_CONFIG.ourCompanyKeyword)) {
        state = 'assigned_us';
    } else if (
        partnerName ||
        descSeldon?.color === 'red' ||
        kodeksCard?.status?.instances?.status === 'Действующий'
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
        rawText: rawText || (state === 'free' ? 'ТЭ: Доступна для закрепления' : 'ТЭ: Закреплена'),
        checkedAt: nowIso
    };

    await kodeksStorage.saveResult(result);
    return { success: true, result };
}
