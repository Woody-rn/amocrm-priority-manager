import type { Client, ClientStatus } from '../types';
import { AMO_API_CONFIG, STORAGE_KEYS } from '../constants';
import { SettingsService } from '../settings';
import { KodeksStorageService } from '../kodeks-storage.service';
import { AI_PRESETS } from './presets';
import {
    LOSS_CATEGORY_MAP,
    LOSS_REASON_CATEGORIES,
    type LossStage
} from './loss-reasons.catalog';

export type PortfolioOutcome = LossStage | 'in_progress' | 'won';

export interface LossDealRecord {
    leadId: string;
    leadName: string;
    leadUrl: string;
    funnel: string;
    status: ClientStatus;
    stage: PortfolioOutcome;
    categoryId: string;
    categoryLabel: string;
    competitor: string | null;
    summary: string;
    analyzedAt: string;
}

export type LossAnalysisCacheMap = Record<string, LossDealRecord>;

interface AmoLeadDto {
    id: number;
    name: string;
    price?: number;
    _embedded?: {
        contacts?: Array<{ id: number }>;
    };
}

interface AmoNoteDto {
    id: number;
    note_type: string;
    created_at: number;
    params?: {
        text?: string;
        content_summary?: string;
        subject?: string;
        income?: boolean;
    };
}

interface AmoTaskDto {
    text?: string;
    complete_till: number;
    is_completed: boolean;
    result?: { text?: string } | unknown[] | null;
}

export class LossAnalysisService {
    private settingsService = new SettingsService();
    private kodeksStorage = new KodeksStorageService();

    async getCache(): Promise<LossAnalysisCacheMap> {
        const res = await chrome.storage.local.get(STORAGE_KEYS.lossAnalysisCache);
        return (res[STORAGE_KEYS.lossAnalysisCache] as LossAnalysisCacheMap) || {};
    }

    async saveCache(cache: LossAnalysisCacheMap): Promise<void> {
        await chrome.storage.local.set({ [STORAGE_KEYS.lossAnalysisCache]: cache });
    }

    async clearCache(): Promise<void> {
        await chrome.storage.local.remove(STORAGE_KEYS.lossAnalysisCache);
    }

    /**
     * Берёт активные сделки менеджера (!isInactive), чтобы работать даже без проставленных статусов.
     */
    filterActivePortfolio(clients: Client[], funnelFilter = 'all'): Client[] {
        return clients.filter((c) => {
            if (!c.leadId || c.isInactive) return false;
            if (funnelFilter !== 'all') {
                const funnelName = (c.directionAndFunnel || '').split(':')[0].trim();
                if (funnelName !== funnelFilter) return false;
            }
            return true;
        });
    }

    private normalizeBaseUrl(rawUrl: string): string {
        const clean = (rawUrl || '').trim().replace(/\/+$/, '');
        if (!clean) return '';
        return clean.startsWith('http') ? clean : `https://${clean}`;
    }
    private async collectFullDealDossier(baseUrl: string, client: Client): Promise<string> {
        const kodeks = await this.kodeksStorage.getByInn(client.originalCompanyINN);
        const lines: string[] = [
            `Сделка #${client.leadId}: ${client.name}`,
            client.directionAndFunnel ? `Воронка и этап: ${client.directionAndFunnel}` : '',
            client.originalCompanyName ? `Компания: ${client.originalCompanyName}` : '',
            kodeks && kodeks.state !== 'not_found'
                ? `Статус в Кодекс (ТЭ): ${kodeks.rawText}${kodeks.partnerName ? ` (${kodeks.partnerName})` : ''}`
                : '',
            client.status !== 'new' ? `Текущий статус в расширении: ${client.status}` : '',
            client.description ? `Заметка в базе: ${client.description}` : ''
        ].filter(Boolean);

        if (!baseUrl) {
            return lines.join('\n');
        }

        const { aiNotesLimit, aiTasksLimit, aiMaxContextNotes } = AMO_API_CONFIG;

        try {
            const [leadRes, notesRes, tasksRes] = await Promise.all([
                fetch(`${baseUrl}/api/v4/leads/${client.leadId}?with=contacts`, {
                    credentials: 'include'
                }),
                fetch(`${baseUrl}/api/v4/leads/${client.leadId}/notes?limit=${aiNotesLimit}&order[created_at]=desc`, {
                    credentials: 'include'
                }),
                fetch(`${baseUrl}/api/v4/tasks?filter[entity_type]=leads&filter[entity_id][]=${client.leadId}&limit=${aiTasksLimit}&order[complete_till]=desc`, {
                    credentials: 'include'
                })
            ]);

            if (leadRes.ok) {
                const lead = (await leadRes.json()) as AmoLeadDto;
                if (lead.price) {
                    lines.push(`Бюджет сделки: ${lead.price} руб.`);
                }

                const rawNotesMap = new Map<number, AmoNoteDto>();
                if (notesRes.ok && notesRes.status !== 204) {
                    const data = (await notesRes.json()) as { _embedded?: { notes?: AmoNoteDto[] } };
                    for (const n of data._embedded?.notes || []) {
                        rawNotesMap.set(n.id, n);
                    }
                }

                const contactIds = (lead._embedded?.contacts || []).map((c) => c.id);
                if (contactIds.length > 0) {
                    const cResponses = await Promise.all(
                        contactIds.map((cid) =>
                            fetch(`${baseUrl}/api/v4/contacts/${cid}/notes?limit=${aiNotesLimit}&order[created_at]=desc`, {
                                credentials: 'include'
                            })
                        )
                    );
                    for (const res of cResponses) {
                        if (res.ok && res.status !== 204) {
                            const data = (await res.json()) as { _embedded?: { notes?: AmoNoteDto[] } };
                            for (const n of data._embedded?.notes || []) {
                                rawNotesMap.set(n.id, n);
                            }
                        }
                    }
                }

                const sortedNotes = Array.from(rawNotesMap.values())
                    .sort((a, b) => a.created_at - b.created_at)
                    .slice(-aiMaxContextNotes);

                const historyLines: string[] = [];
                for (const n of sortedNotes) {
                    const dateStr = new Date(n.created_at * 1000).toLocaleDateString('ru-RU');
                    if (n.note_type === 'amomail_message' || n.note_type === 'mail_message') {
                        const dir = n.params?.income ? 'Входящее письмо' : 'Исходящее письмо';
                        const subj = n.params?.subject ? ` [${n.params.subject}]` : '';
                        const body = (n.params?.content_summary || n.params?.text || '')
                            .replace(/\s+/g, ' ')
                            .trim();
                        if (body || subj) {
                            historyLines.push(`- [${dateStr}] ${dir}${subj}: ${body.slice(0, 320)}`);
                        }
                    } else if (n.note_type === 'common' && n.params?.text) {
                        const clean = n.params.text.replace(/\s+/g, ' ').trim();
                        if (clean) {
                            historyLines.push(`- [${dateStr}] Примечание: ${clean.slice(0, 350)}`);
                        }
                    }
                }

                if (historyLines.length > 0) {
                    lines.push('Переписка и примечания:');
                    lines.push(...historyLines);
                }
            }

            if (tasksRes.ok && tasksRes.status !== 204) {
                const tasksData = (await tasksRes.json()) as { _embedded?: { tasks?: AmoTaskDto[] } };
                const tasks = (tasksData._embedded?.tasks || [])
                    .sort((a, b) => a.complete_till - b.complete_till)
                    .slice(-8);

                const taskLines: string[] = [];
                for (const t of tasks) {
                    const taskText = (t.text || '').replace(/\s+/g, ' ').trim();
                    let resText = '';
                    if (t.result && !Array.isArray(t.result) && typeof t.result === 'object') {
                        resText = String((t.result as { text?: string }).text || '')
                            .replace(/\s+/g, ' ')
                            .trim();
                    }
                    if (resText) {
                        taskLines.push(`- Задача "${taskText.slice(0, 80)}" -> Итог: ${resText.slice(0, 240)}`);
                    } else if (taskText) {
                        taskLines.push(`- Задача (${t.is_completed ? 'выполнена' : 'в работе'}): ${taskText.slice(0, 120)}`);
                    }
                }

                if (taskLines.length > 0) {
                    lines.push('Задачи и итоги:');
                    lines.push(...taskLines);
                }
            }
        } catch {
            // При сетевом сбое используем данные локальной карточки
        }

        return lines.join('\n');
    }

    private buildBatchPrompt(dossiers: Array<{ client: Client; text: string }>): {
        systemPrompt: string;
        userPrompt: string;
    } {
        const categoriesList = LOSS_REASON_CATEGORIES.map(
            (c) => `- "${c.id}" [${c.stage === 'before_demo' ? 'ДО ДЕМО' : 'ПОСЛЕ ДЕМО'}]: ${c.label} (${c.hint})`
        ).join('\n');

        const systemPrompt = `Ты — руководитель отдела B2B-продаж инженерного и нормативного ПО (nanoCAD, Техэксперт, Кодекс).
Проанализируй полную историю каждой сделки (переписку, письма, примечания, задачи) и определи реальный исход по каждой сделке.

ВАРИАНТЫ ПОЛЯ "stage":
- "won" — действующий клиент, уже купил или идёт сопровождение/продление (НЕ отказ).
- "in_progress" — идёт нормальный рабочий диалог, согласование или назначено демо (НЕ отказ).
- "before_demo" — отказ от демонстрации / на старте (отказались смотреть, перенесли на полгода, недозвон, нецелевой, сидят на конкуренте).
- "after_demo" — не купили после демонстрации или КП.

СПРАВОЧНИК ПРИЧИН (заполняется для "before_demo" и "after_demo"):
${categoriesList}

ПРАВИЛА ОТВЕТА:
1. Верни ТОЛЬКО валидный JSON-массив объектов без markdown и лишнего текста.
2. Формат каждого элемента массива:
{
  "leadId": "строка ID сделки",
  "stage": "before_demo" | "after_demo" | "in_progress" | "won",
  "categoryId": "код из справочника (или null, если stage = won / in_progress)",
  "competitor": "название ПО конкурента (AutoCAD, Компас-3D, Гарант и т.д.) или null",
  "summary": "1-2 конкретных предложения на русском языке: что происходит по сделке или точная причина отказа"
}`;

        const userPrompt = dossiers
            .map((d, idx) => `=== СДЕЛКА #${idx + 1} ===\n${d.text}`)
            .join('\n\n');

        return { systemPrompt, userPrompt };
    }
    async analyzeBatch(
        clients: Client[],
        onProgress?: (done: number, total: number, statusText?: string) => void,
        shouldStop?: () => boolean
    ): Promise<LossAnalysisCacheMap> {
        const settings = await this.settingsService.getSettings();
        const baseUrl = this.normalizeBaseUrl(settings.baseUrl);
        const cache = await this.getCache();

        if (clients.length === 0) return cache;

        if (settings.aiProvider === 'gigachat' && !settings.aiApiKey.trim()) {
            throw new Error('Укажите Authorization key от GigaChat в разделе «Настройки → ИИ-Ассистент».');
        }

        const CHUNK_SIZE = settings.aiProvider === 'google' ? 10 : 5;
        let processed = 0;

        for (let i = 0; i < clients.length; i += CHUNK_SIZE) {
            if (shouldStop?.()) break;

            const slice = clients.slice(i, i + CHUNK_SIZE);
            onProgress?.(
                processed,
                clients.length,
                `Загружаем историю из amoCRM (${processed + 1}–${Math.min(processed + slice.length, clients.length)} из ${clients.length})...`
            );

            const batch: Array<{ client: Client; text: string }> = [];
            for (const client of slice) {
                if (shouldStop?.()) break;
                const text = await this.collectFullDealDossier(baseUrl, client);
                batch.push({ client, text });
            }

            if (batch.length === 0 || shouldStop?.()) break;

            onProgress?.(
                processed,
                clients.length,
                `Отправляем пачку (${batch.length} шт.) в ИИ...`
            );

            if (settings.aiProvider === 'mock') {
                for (const { client } of batch) {
                    const isWon = client.status === 'active' || client.status === 'renewal';
                    const isAfter = client.status === 'cold_refusal_demo';
                    const stage: PortfolioOutcome = isWon
                        ? 'won'
                        : isAfter
                            ? 'after_demo'
                            : 'before_demo';
                    const cat =
                        stage === 'before_demo' || stage === 'after_demo'
                            ? LOSS_CATEGORY_MAP.get(
                                stage === 'after_demo'
                                    ? 'after_low_value_price'
                                    : 'before_competitor_active'
                            )!
                            : null;

                    cache[client.leadId!] = {
                        leadId: client.leadId!,
                        leadName: client.name,
                        leadUrl: client.leadUrl || `/leads/detail/${client.leadId}`,
                        funnel: client.directionAndFunnel || '',
                        status: client.status,
                        stage,
                        categoryId: cat?.id || 'none',
                        categoryLabel:
                            cat?.label || (stage === 'won' ? 'Действующий клиент' : 'В работе'),
                        competitor: client.status.includes('competitor') ? 'AutoCAD' : null,
                        summary: `Тестовый разбор истории сделки «${client.name}».`,
                        analyzedAt: new Date().toISOString()
                    };
                }
            } else {
                const { systemPrompt, userPrompt } = this.buildBatchPrompt(batch);
                const preset = AI_PRESETS[settings.aiProvider];
                const reqBaseUrl =
                    settings.aiProvider === 'google' ? preset.baseUrl : settings.aiBaseUrl;
                const reqModel =
                    settings.aiProvider === 'google' ? preset.defaultModel : settings.aiModel;

                const response = (await chrome.runtime.sendMessage({
                    action: 'aiChatCompletion',
                    payload: {
                        baseUrl: reqBaseUrl,
                        apiKey: settings.aiApiKey,
                        model: reqModel,
                        systemPrompt,
                        userPrompt
                    }
                })) as { success: boolean; content?: string; error?: string };

                if (!response?.success || !response.content) {
                    throw new Error(response?.error || 'Нейросеть не вернула результат разбора.');
                }

                const parsedItems = this.parseBatchJson(response.content);
                const byId = new Map(parsedItems.map((item) => [String(item.leadId), item]));

                for (const { client } of batch) {
                    const rawItem = byId.get(String(client.leadId));
                    const rawStage = String(rawItem?.stage || '').trim() as PortfolioOutcome;
                    const stage: PortfolioOutcome =
                        rawStage === 'before_demo' ||
                        rawStage === 'after_demo' ||
                        rawStage === 'in_progress' ||
                        rawStage === 'won'
                            ? rawStage
                            : 'in_progress';

                    const cat =
                        (stage === 'before_demo' || stage === 'after_demo') && rawItem?.categoryId
                            ? LOSS_CATEGORY_MAP.get(rawItem.categoryId) ||
                            LOSS_CATEGORY_MAP.get(
                                stage === 'after_demo'
                                    ? 'after_ghosted_after_kp'
                                    : 'before_competitor_active'
                            )!
                            : stage === 'before_demo' || stage === 'after_demo'
                                ? LOSS_CATEGORY_MAP.get(
                                    stage === 'after_demo'
                                        ? 'after_ghosted_after_kp'
                                        : 'before_competitor_active'
                                )!
                                : null;

                    cache[client.leadId!] = {
                        leadId: client.leadId!,
                        leadName: client.name,
                        leadUrl: client.leadUrl || `/leads/detail/${client.leadId}`,
                        funnel: client.directionAndFunnel || '',
                        status: client.status,
                        stage,
                        categoryId: cat?.id || 'none',
                        categoryLabel:
                            cat?.label ||
                            (stage === 'won' ? 'Действующий клиент' : 'В активной работе'),
                        competitor:
                            rawItem?.competitor && rawItem.competitor !== 'null'
                                ? String(rawItem.competitor).trim()
                                : null,
                        summary:
                            (rawItem?.summary || '').trim() ||
                            'Вывод по истории сделки сформирован без деталей.',
                        analyzedAt: new Date().toISOString()
                    };
                }
            }

            await this.saveCache(cache);
            processed += batch.length;
            onProgress?.(processed, clients.length, `Разобрано и сохранено: ${processed} из ${clients.length}`);
        }

        return cache;
    }

    private parseBatchJson(rawText: string): Array<{
        leadId?: string;
        stage?: string;
        categoryId?: string | null;
        competitor?: string | null;
        summary?: string;
    }> {
        const cleaned = rawText
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();

        const arrayMatch = cleaned.match(/\[[\s\S]*]/);
        if (!arrayMatch) {
            throw new Error('ИИ вернул ответ не в формате JSON-массива.');
        }

        const parsed = JSON.parse(arrayMatch[0]);
        return Array.isArray(parsed) ? parsed : [];
    }
}
