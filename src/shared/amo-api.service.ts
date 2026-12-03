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

interface AmoTaskDto {
    entity_id: number;
    entity_type: string;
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
     * Полная синхронизация активных сделок:
     * 1) Все активные сделки, где текущий пользователь — ответственный;
     * 2) Сделки коллег, по которым на текущего пользователя стоят открытые задачи;
     * 3) Проверка остальных сделок из локальной БД (включая бывшие Wild):
     *    - если сделка ещё в работе в amoCRM — она остаётся активной и обновляется;
     *    - если сделка закрыта (142/143) или удалена в amoCRM — помечается как isInactive.
     */
    async fetchAllActiveDeals(
        existingClients: Client[] = [],
        onProgress?: (message: string) => void
    ): Promise<Client[]> {
        onProgress?.('Определяем профиль пользователя...');
        const userId = await this.getCurrentUserId();

        onProgress?.('Загружаем справочник воронок...');
        const { pipelineMap, statusMap } = await this.fetchPipelines();

        const activeLeadsMap = new Map<number, AmoLeadDto>();

        // 1. Загружаем все активные сделки текущего ответственного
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
                    activeLeadsMap.set(lead.id, lead);
                }
            }

            onProgress?.(`Загружено ваших сделок в работе: ${activeLeadsMap.size}...`);

            if (leads.length < 250) break;
            page++;
            await this.sleep(250);
        }

        // 2. Собираем ID сделок из открытых задач текущего пользователя (в т.ч. по сделкам коллег)
        onProgress?.('Проверяем открытые задачи...');
        const taskLeadIds = await this.fetchOpenTaskLeadIds(userId);

        // 3. Собираем ID всех существующих сделок из локальной БД (включая бывшие Wild)
        const localLeadIds = existingClients
            .map((c) => Number(c.leadId))
            .filter((id) => Number.isFinite(id) && id > 0);

        // Объединяем дополнительные ID, которых не было в списке ответственного
        const extraIdsToVerify = Array.from(
            new Set([...taskLeadIds, ...localLeadIds])
        ).filter((id) => !activeLeadsMap.has(id));

        if (extraIdsToVerify.length > 0) {
            onProgress?.(`Проверяем ещё ${extraIdsToVerify.length} сделок из задач и базы...`);
            const extraLeads = await this.fetchLeadsByIds(extraIdsToVerify);
            for (const lead of extraLeads) {
                // Если сделка в amoCRM не закрыта — оставляем её активной!
                if (!this.CLOSED_STATUS_IDS.has(lead.status_id)) {
                    activeLeadsMap.set(lead.id, lead);
                }
            }
        }

        const allActiveLeads = Array.from(activeLeadsMap.values());

        // 4. Загружаем реквизиты всех привязанных компаний
        const companyIds = Array.from(
            new Set(allActiveLeads.flatMap((l) => (l._embedded?.companies || []).map((c) => c.id)))
        );

        const companiesMap = await this.fetchCompaniesByIds(companyIds, (loaded, total) => {
            onProgress?.(`Загружаем реквизиты компаний: ${loaded} из ${total}...`);
        });

        return allActiveLeads.map((lead) => {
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

    /**
     * Возвращает ID сделок, по которым на пользователя назначены незавершённые задачи.
     */
    private async fetchOpenTaskLeadIds(userId: number): Promise<number[]> {
        const ids = new Set<number>();
        let page = 1;

        while (true) {
            const url = `/api/v4/tasks?filter[responsible_user_id][]=${userId}&filter[entity_type]=leads&filter[is_completed]=0&limit=250&page=${page}`;
            const res = await fetch(url);

            if (res.status === 204 || !res.ok) break;

            const data = (await res.json()) as { _embedded?: { tasks?: AmoTaskDto[] } };
            const tasks = data._embedded?.tasks || [];
            if (tasks.length === 0) break;

            for (const t of tasks) {
                if (t.entity_id) ids.add(t.entity_id);
            }

            if (tasks.length < 250) break;
            page++;
            await this.sleep(200);
        }

        return Array.from(ids);
    }

    /**
     * Пакетно загружает сделки по списку их ID (по 250 штук за запрос).
     */
    private async fetchLeadsByIds(ids: number[]): Promise<AmoLeadDto[]> {
        const result: AmoLeadDto[] = [];
        if (ids.length === 0) return result;

        for (let i = 0; i < ids.length; i += 250) {
            const chunk = ids.slice(i, i + 250);
            const query = chunk.map((id) => `filter[id][]=${id}`).join('&');
            const res = await fetch(`/api/v4/leads?${query}&with=companies&limit=250`);

            if (res.ok && res.status !== 204) {
                const data = (await res.json()) as { _embedded?: { leads?: AmoLeadDto[] } };
                result.push(...(data._embedded?.leads || []));
            }

            if (i + 250 < ids.length) {
                await this.sleep(200);
            }
        }

        return result;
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
            : new Map<number, { id: number; name: string; inn: string | null }>();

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