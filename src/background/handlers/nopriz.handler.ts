import type { NoprizCheckResult } from '../../shared/types';
import { NoprizStorageService } from '../../shared/nopriz-storage.service';

export interface NoprizCheckMessage {
    action: 'noprizCheckInn';
    inn: string;
    force?: boolean;
}

interface NoprizApiMember {
    id?: number;
    inn?: string;
    director?: string;
    registry_registration_date?: string;
    exclusion_date?: string;
    registry_exclusion_date?: string;
    member_status_date?: string;
    member_status?: {
        code?: string;
        title?: string;
    };
    sro?: {
        full_description?: string;
        registration_number?: string;
        deactivate_message?: string;
    };
}

interface NoprizApiResponse {
    data?: {
        data?: NoprizApiMember[];
    };
}

const noprizStorage = new NoprizStorageService();
const NOPRIZ_API_URL =
    'https://' + 'reestr.nopriz.ru' + '/api/sro/all/member/list';

function formatIsoDateToRu(raw: string | undefined): string {
    if (!raw) return '';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}.${match[2]}.${match[1]}` : raw.split('T')[0];
}

export async function handleNoprizCheckInn(
    rawInn: string,
    force = false
): Promise<{ success: boolean; result?: NoprizCheckResult; error?: string }> {
    const inn = (rawInn || '').trim();
    if (!/^\d{10,12}$/.test(inn)) {
        return { success: false, error: 'Некорректный формат ИНН' };
    }

    if (!force) {
        const cached = await noprizStorage.getByInn(inn);
        if (cached && noprizStorage.isFresh(cached)) {
            return { success: true, result: cached };
        }
    }

    try {
        const response = await fetch(NOPRIZ_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json, text/plain, */*'
            },
            body: JSON.stringify({
                filters: {},
                page: 1,
                pageCount: '20',
                sortBy: {},
                searchString: inn
            })
        });

        if (!response.ok) {
            return { success: false, error: `Ошибка сервера НОПРИЗ (HTTP ${response.status})` };
        }

        const json = (await response.json()) as NoprizApiResponse;
        const items = Array.isArray(json?.data?.data) ? json.data.data : [];
        const exactMatches = items.filter((item) => (item.inn || '').trim() === inn);

        if (exactMatches.length === 0) {
            const notFoundResult: NoprizCheckResult = {
                inn,
                state: 'not_found',
                memberId: null,
                sroName: '',
                sroRegNumber: '',
                regDate: '',
                exclusionDate: '',
                director: '',
                checkedAt: new Date().toISOString()
            };
            await noprizStorage.saveResult(notFoundResult);
            return { success: true, result: notFoundResult };
        }

        const isTrulyActive = (m: NoprizApiMember) =>
            String(m.member_status?.code) === '1' && !m.sro?.deactivate_message;

        const activeMatch = exactMatches.find(isTrulyActive);
        const target = activeMatch || exactMatches[0];
        const isActive = isTrulyActive(target);

        const rawExclusion =
            target.exclusion_date ||
            target.registry_exclusion_date ||
            (!isActive ? target.member_status_date : '');

        const result: NoprizCheckResult = {
            inn,
            state: isActive ? 'active' : 'excluded',
            memberId: typeof target.id === 'number' ? target.id : null,
            sroName: (target.sro?.full_description || '').trim(),
            sroRegNumber: (target.sro?.registration_number || '').trim(),
            regDate: formatIsoDateToRu(target.registry_registration_date),
            exclusionDate: formatIsoDateToRu(rawExclusion),
            director: (target.director || '').trim(),
            checkedAt: new Date().toISOString()
        };

        await noprizStorage.saveResult(result);
        return { success: true, result };
    } catch (err) {
        return {
            success: false,
            error: `Сбой запроса к реестру НОПРИЗ: ${(err as Error).message}`
        };
    }
}
