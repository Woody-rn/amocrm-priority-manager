import type { FsaAccreditationState, FsaCheckResult } from '../../shared/types';
import { FsaStorageService } from '../../shared/fsa-storage.service';

export interface FsaCheckMessage {
    action: 'fsaCheckInn';
    inn: string;
    force?: boolean;
}

interface FsaApiItem {
    id?: number;
    applicantInn?: string;
    fullName?: string;
    idStatus?: number;
    nameStatus?: string;
    nameType?: string;
    regNumber?: string;
    regDate?: string;
    oaDescription?: string;
}

interface FsaApiResponse {
    items?: FsaApiItem[];
}

const fsaStorage = new FsaStorageService();
const FSA_BASE_URL = 'https://' + 'pub.fsa.gov.ru';
const FSA_LOGIN_URL = `${FSA_BASE_URL}/login`;
const FSA_API_URL = `${FSA_BASE_URL}/api/v1/ral/common/showcases/get`;

let cachedAuthHeader: string | null = null;

async function getFsaAuthHeader(forceRefresh = false): Promise<string | null> {
    if (!forceRefresh && cachedAuthHeader) {
        return cachedAuthHeader;
    }

    const res = await fetch(FSA_LOGIN_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/plain, */*',
            Authorization: 'Bearer null'
        },
        body: JSON.stringify({
            username: 'anonymous',
            password: 'hrgesf7HDR67Bd'
        })
    });

    if (!res.ok) {
        return null;
    }

    const authHeader = res.headers.get('Authorization') || res.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
        cachedAuthHeader = authHeader;
        return authHeader;
    }

    return null;
}

function formatIsoDateToRu(raw: string | undefined): string {
    if (!raw) return '';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[3]}.${match[2]}.${match[1]}` : raw;
}

function mapStatusToState(item: FsaApiItem): FsaAccreditationState {
    const label = (item.nameStatus || '').toLowerCase();
    if (item.idStatus === 6 || label.includes('действ')) return 'active';
    if (label.includes('приостанов')) return 'suspended';
    return 'terminated';
}

export async function handleFsaCheckInn(
    rawInn: string,
    force = false
): Promise<{ success: boolean; result?: FsaCheckResult; error?: string }> {
    const inn = (rawInn || '').trim();
    if (!/^\d{10,12}$/.test(inn)) {
        return { success: false, error: 'Некорректный формат ИНН' };
    }

    if (!force) {
        const cached = await fsaStorage.getByInn(inn);
        if (cached && fsaStorage.isFresh(cached)) {
            return { success: true, result: cached };
        }
    }

    try {
        let authHeader = await getFsaAuthHeader(false);
        if (!authHeader) {
            return { success: false, error: 'Не удалось получить гостевой токен ФСА' };
        }

        const sendRequest = (token: string) =>
            fetch(FSA_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json, text/plain, */*',
                    Authorization: token
                },
                body: JSON.stringify({
                    columns: [{ name: 'applicantInn', search: inn, type: 0 }],
                    sort: ['-id'],
                    limit: 10,
                    offset: 0,
                    page: 0,
                    sortBy: 'id',
                    sortDest: 'desc',
                    numberOfAllRecords: false
                })
            });

        let response = await sendRequest(authHeader);

        if (response.status === 401 || response.status === 403) {
            authHeader = await getFsaAuthHeader(true);
            if (authHeader) {
                response = await sendRequest(authHeader);
            }
        }

        if (!response.ok) {
            return { success: false, error: `Ошибка сервера ФСА (HTTP ${response.status})` };
        }

        const json = (await response.json()) as FsaApiResponse;
        const items = Array.isArray(json?.items) ? json.items : [];
        const exactMatches = items.filter((item) => (item.applicantInn || '').trim() === inn);

        if (exactMatches.length === 0) {
            const notFoundResult: FsaCheckResult = {
                inn,
                state: 'not_found',
                recordId: null,
                statusLabel: '',
                typeLabel: '',
                regNumber: '',
                labName: '',
                regDate: '',
                scopeDescription: '',
                checkedAt: new Date().toISOString()
            };
            await fsaStorage.saveResult(notFoundResult);
            return { success: true, result: notFoundResult };
        }

        const activeMatch = exactMatches.find((m) => mapStatusToState(m) === 'active');
        const suspendedMatch = exactMatches.find((m) => mapStatusToState(m) === 'suspended');
        const target = activeMatch || suspendedMatch || exactMatches[0];
        const state = mapStatusToState(target);

        const rawScope = (target.oaDescription || '').replace(/\s+/g, ' ').trim();
        const scopeDescription =
            rawScope.length > 220 ? `${rawScope.slice(0, 217)}...` : rawScope;

        const result: FsaCheckResult = {
            inn,
            state,
            recordId: typeof target.id === 'number' ? target.id : null,
            statusLabel: (target.nameStatus || '').trim(),
            typeLabel: (target.nameType || '').trim(),
            regNumber: (target.regNumber || '').trim(),
            labName: (target.fullName || '').trim(),
            regDate: formatIsoDateToRu(target.regDate),
            scopeDescription,
            checkedAt: new Date().toISOString()
        };

        await fsaStorage.saveResult(result);
        return { success: true, result };
    } catch (err) {
        return {
            success: false,
            error: `Сбой запроса к реестру ФСА: ${(err as Error).message}`
        };
    }
}
