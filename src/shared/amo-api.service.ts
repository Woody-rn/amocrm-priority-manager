import type { Client } from './types';
import { createClient } from './storage';
import { parseClientName, extractParserCompanyName } from './utils/parsers';

interface AmoCustomFieldValue {
    field_id: number;
    values?: Array<{ value?: string | number | null }>;
}

interface AmoLeadDto {
    id: number;
    name: string;
    pipeline_id: number;
    status_id: number;
    _embedded?: {
        companies?: Array<{ id: number }>;
    };
}

interface AmoCompanyDto {
    id: number;
    name: string;
    custom_fields_values?: AmoCustomFieldValue[] | null;
}

interface AmoPipelineDto {
    id: number;
    name: string;
    _embedded?: {
        statuses?: Array<{ id: number; name: string }>;
    };
}

export class AmoApiService {
    private readonly INN_FIELD_ID = 1699317;
    private readonly CLOSED_STATUS_IDS = new Set([142, 143]);

    private sleep(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    /**
     * Получает ID текущего авторизованного пользователя amoCRM.
     */
    async getCurrentUserId(): Promise<number> {
        const res = await fetch('/api/v4/account');
        if (!res.ok) {
            throw new Error(`Ошибка авторизации amoCRM (HTTP ${res.status})`);
        }
        const data = (await res.json()) as { current_user_id?: number };
        if (!data.current_user_id) {
            throw new Error('Не удалось определить ID пользователя amoCRM');
        }
        return data.current_user_id;
    }

    /**
     * Загружает все активные сделки пользователя, воронки и данные компаний (название, ИНН).
     */
    async fetchAllActiveDeals(onProgress?: (message: string) => void): Promise<Client[]> {
        onProgress?.('Определяем профиль пользователя...');
        const userId = await this.getCurrentUserId();

        onProgress?.('Загружаем справочник воронок...');
        const { pipelineMap, statusMap } = await this.fetchPipelines();

        const activeLeads: AmoLeadDto[] = [];
        let page = 1;

        while (true) {
            const url = `/api/v4/leads?filter[responsible_user_id][]=${userId}&with=companies&limit=250&page=${page}`;
            const res = await fetch(url);

            if (res.status === 204) break;
            if (!res.ok) {
                throw new Error(`Ошибка загрузки сделок (HTTP ${res.status})`);
            }

            const data = (await res.json()) as { _embedded?: { leads?: AmoLeadDto[] } };
            const leads = data._embedded?.leads || [];
            if (leads.length === 0) break;

            for (const lead of leads) {
                if (!this.CLOSED_STATUS_IDS.has(lead.status_id)) {
                    activeLeads.push(lead);
                }
            }

            onProgress?.(`Загружено сделок в работе: ${activeLeads.length}...`);

            if (leads.length < 250) break;
            page++;
            await this.sleep(250);
        }

        // Собираем уникальные ID компаний
        const companyIds = Array.from(
            new Set(activeLeads.flatMap((l) => (l._embedded?.companies || []).map((c) => c.id)))
        );

        const companiesMap = await this.fetchCompaniesByIds(companyIds, (loaded, total) => {
            onProgress?.(`Загружаем реквизиты компаний: ${loaded} из ${total}...`);
        });

        // Преобразуем в формат Client для локальной БД
        return activeLeads.map((lead) => {
            const cleanName = parseClientName(lead.name) || lead.name;
            const compId = lead._embedded?.companies?.[0]?.id;
            const comp = compId ? companiesMap.get(compId) : undefined;

            const pipeName = pipelineMap.get(lead.pipeline_id) || 'Воронка';
            const stageName = statusMap.get(lead.status_id) || 'Этап';

            return createClient({
                name: cleanName,
                status: 'new',
                leadId: String(lead.id),
                leadUrl: `/leads/detail/${lead.id}`,
                parserCompanyName: extractParserCompanyName(cleanName),
                originalCompanyName: comp?.name || null,
                originalCompanyINN: comp?.inn || null,
                companyUrl: comp ? `/companies/detail/${comp.id}` : null,
                directionAndFunnel: `${pipeName}: ${stageName}`,
                description: null,
                aiRecommendedStatus: null,
                aiScore: null,
                aiLastAnalyzedAt: null
            });
        });
    }

    private async fetchPipelines(): Promise<{
        pipelineMap: Map<number, string>;
        statusMap: Map<number, string>;
    }> {
        const res = await fetch('/api/v4/leads/pipelines');
        const pipelineMap = new Map<number, string>();
        const statusMap = new Map<number, string>();

        if (!res.ok) return { pipelineMap, statusMap };

        const data = (await res.json()) as { _embedded?: { pipelines?: AmoPipelineDto[] } };
        for (const p of data._embedded?.pipelines || []) {
            pipelineMap.set(p.id, p.name);
            for (const s of p._embedded?.statuses || []) {
                statusMap.set(s.id, s.name);
            }
        }

        return { pipelineMap, statusMap };
    }

    private async fetchCompaniesByIds(
        ids: number[],
        onBatch?: (loaded: number, total: number) => void
    ): Promise<Map<number, { id: number; name: string; inn: string | null }>> {
        const result = new Map<number, { id: number; name: string; inn: string | null }>();
        if (ids.length === 0) return result;

        for (let i = 0; i < ids.length; i += 250) {
            const chunk = ids.slice(i, i + 250);
            const query = chunk.map((id) => `filter[id][]=${id}`).join('&');
            const res = await fetch(`/api/v4/companies?${query}&limit=250`);

            if (res.ok && res.status !== 204) {
                const data = (await res.json()) as { _embedded?: { companies?: AmoCompanyDto[] } };
                for (const comp of data._embedded?.companies || []) {
                    const innField = (comp.custom_fields_values || []).find(
                        (f) => f.field_id === this.INN_FIELD_ID
                    );
                    const rawInn = innField?.values?.[0]?.value;
                    result.set(comp.id, {
                        id: comp.id,
                        name: comp.name,
                        inn: rawInn != null ? String(rawInn).trim() : null
                    });
                }
            }

            onBatch?.(Math.min(i + chunk.length, ids.length), ids.length);
            if (i + 250 < ids.length) {
                await this.sleep(250);
            }
        }

        return result;
    }

    /**
     * Точечно загружает одну сделку с компанией и воронкой (для новых Wild-сделок).
     */
    async fetchSingleDeal(leadId: string): Promise<Client | null> {
        const res = await fetch(`/api/v4/leads/${leadId}?with=companies`);
        if (!res.ok) return null;

        const lead = (await res.json()) as AmoLeadDto;
        const { pipelineMap, statusMap } = await this.fetchPipelines();

        const compId = lead._embedded?.companies?.[0]?.id;
        const companiesMap = compId
            ? await this.fetchCompaniesByIds([compId])
            : new Map();
        const comp = compId ? companiesMap.get(compId) : undefined;

        const cleanName = parseClientName(lead.name) || lead.name;
        const pipeName = pipelineMap.get(lead.pipeline_id) || 'Воронка';
        const stageName = statusMap.get(lead.status_id) || 'Этап';

        return createClient({
            name: cleanName,
            status: 'new',
            leadId: String(lead.id),
            leadUrl: `/leads/detail/${lead.id}`,
            parserCompanyName: extractParserCompanyName(cleanName),
            originalCompanyName: comp?.name || null,
            originalCompanyINN: comp?.inn || null,
            companyUrl: comp ? `/companies/detail/${comp.id}` : null,
            directionAndFunnel: `${pipeName}: ${stageName}`,
            description: null,
            aiRecommendedStatus: null,
            aiScore: null,
            aiLastAnalyzedAt: null
        });
    }

}
