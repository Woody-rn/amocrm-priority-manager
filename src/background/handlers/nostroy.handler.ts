import type { NostroyCheckResult } from '../../shared/types';
import { NostroyStorageService } from '../../shared/nostroy-storage.service';

export interface NostroyCheckMessage {
    action: 'nostroyCheckInn';
    inn: string;
    force?: boolean;
}

interface NostroyApiMember {
    id?: number;
    inn?: string;
    director?: string;
    registry_registration_date_time_string?: string;
    exclusion_date?: string;
    registry_exclusion_date?: string;
    member_status_date?: string;
    member_status?: {
        id?: number;
        code?: string;
        title?: string;
    };
    sro?: {
        id?: number;
        full_description?: string;
        registration_number?: string;
    };
}

interface NostroyApiResponse {
    data?: {
        data?: NostroyApiMember[];
    };
}

const nostroyStorage = new NostroyStorageService();
const NOSTROY_API_URL =
    'https://' + 'reestr.nostroy.ru' + '/api/sro/all/member/list';

export async function handleNostroyCheckInn(
    rawInn: string,
    force = false
): Promise<{ success: boolean; result?: NostroyCheckResult; error?: string }> {
    const inn = (rawInn || '').trim();
    if (!/^\d{10,12}$/.test(inn)) {
        return { success: false, error: 'Некорректный формат ИНН' };
    }

    if (!force) {
        const cached = await nostroyStorage.getByInn(inn);
        if (cached && nostroyStorage.isFresh(cached)) {
            return { success: true, result: cached };
        }
    }

    try {
        const response = await fetch(NOSTROY_API_URL, {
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
            return { success: false, error: `Ошибка сервера НОСТРОЙ (HTTP ${response.status})` };
        }

        const json = (await response.json()) as NostroyApiResponse;
        const items = Array.isArray(json?.data?.data) ? json.data.data : [];
        const exactMatches = items.filter((item) => (item.inn || '').trim() === inn);

        if (exactMatches.length === 0) {
            const notFoundResult: NostroyCheckResult = {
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
            await nostroyStorage.saveResult(notFoundResult);
            return { success: true, result: notFoundResult };
        }

        const activeMatch = exactMatches.find((m) => String(m.member_status?.code) === '1');
        const target = activeMatch || exactMatches[0];
        const isActive = String(target.member_status?.code) === '1';

        const rawExclusion =
            target.exclusion_date ||
            target.registry_exclusion_date ||
            (!isActive ? target.member_status_date : '') ||
            '';

        const result: NostroyCheckResult = {
            inn,
            state: isActive ? 'active' : 'excluded',
            memberId: typeof target.id === 'number' ? target.id : null,
            sroName: (target.sro?.full_description || '').trim(),
            sroRegNumber: (target.sro?.registration_number || '').trim(),
            regDate: (target.registry_registration_date_time_string || '').split(' ')[0] || '',
            exclusionDate: rawExclusion.split(' ')[0] || '',
            director: (target.director || '').trim(),
            checkedAt: new Date().toISOString()
        };

        await nostroyStorage.saveResult(result);
        return { success: true, result };
    } catch (err) {
        return {
            success: false,
            error: `Сбой запроса к реестру НОСТРОЙ: ${(err as Error).message}`
        };
    }
}
