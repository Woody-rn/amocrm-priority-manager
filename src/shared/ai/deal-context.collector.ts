import type { DealAnalysisContext, DealNoteItem, DealTaskItem } from './types';
import { StorageService } from '../storage';
import { AMO_API_CONFIG } from '../constants';
import { getCompanyGroupKey, buildClientIndexes } from '../utils/build-client-indexes';
import { KodeksStorageService } from '../kodeks-storage.service';

interface RawLeadDetail {
    id: number;
    name: string;
    price?: number;
    pipeline_id: number;
    status_id: number;
    _embedded?: {
        companies?: Array<{ id: number }>;
        contacts?: Array<{ id: number }>;
    };
}

interface RawNote {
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

interface RawTask {
    text?: string;
    complete_till: number;
    is_completed: boolean;
    result?: { text?: string } | unknown[] | null;
}

export class DealContextCollector {
    private storage = new StorageService();
    private kodeksStorage = new KodeksStorageService();

    async collect(leadId: string): Promise<DealAnalysisContext> {
        const {
            innFieldId,
            aiTasksLimit,
            aiNotesLimit,
            aiMaxContextNotes
        } = AMO_API_CONFIG;

        // 1. Загружаем сделку, примечания сделки, задачи сделки и воронки
        const [leadRes, leadNotesRes, tasksRes, pipesRes, allClients] = await Promise.all([
            fetch(`/api/v4/leads/${leadId}?with=contacts,companies`),
            fetch(`/api/v4/leads/${leadId}/notes?limit=${aiNotesLimit}&order[created_at]=desc`),
            fetch(`/api/v4/tasks?filter[entity_type]=leads&filter[entity_id][]=${leadId}&limit=${aiTasksLimit}&order[complete_till]=desc`),
            fetch('/api/v4/leads/pipelines'),
            this.storage.getAllClients()
        ]);

        if (!leadRes.ok) {
            throw new Error(`Не удалось загрузить сделку #${leadId} (HTTP ${leadRes.status})`);
        }

        const lead = (await leadRes.json()) as RawLeadDetail;

        // 2. Воронка и этап
        let pipelineAndStage = 'Неизвестная воронка';
        if (pipesRes.ok) {
            const pipesData = (await pipesRes.json()) as {
                _embedded?: {
                    pipelines?: Array<{
                        id: number;
                        name: string;
                        _embedded?: { statuses?: Array<{ id: number; name: string }> };
                    }>;
                };
            };
            const pipe = pipesData._embedded?.pipelines?.find((p) => p.id === lead.pipeline_id);
            const stage = pipe?._embedded?.statuses?.find((s) => s.id === lead.status_id);
            if (pipe) {
                pipelineAndStage = `${pipe.name}: ${stage?.name || 'Этап'}`;
            }
        }

        // 3. Привязанная компания (реквизиты + задачи по компании)
        let companyName: string | null = null;
        let companyInn: string | null = null;
        let companyTasks: DealTaskItem[] = [];

        const [firstCompany] = lead._embedded?.companies || [];
        const companyId = firstCompany?.id;

        if (companyId) {
            const [compRes, compTasksRes] = await Promise.all([
                fetch(`/api/v4/companies/${companyId}`),
                fetch(`/api/v4/tasks?filter[entity_type]=companies&filter[entity_id][]=${companyId}&limit=${aiTasksLimit}&order[complete_till]=desc`)
            ]);

            if (compRes.ok) {
                const comp = (await compRes.json()) as {
                    name: string;
                    custom_fields_values?: Array<{
                        field_id: number;
                        values?: Array<{ value?: string | number | null }>;
                    }> | null;
                };
                companyName = comp.name || null;
                const innField = (comp.custom_fields_values || []).find(
                    (f) => f.field_id === innFieldId
                );
                const [firstInnVal] = innField?.values || [];
                const rawInn = firstInnVal?.value;
                companyInn = rawInn != null ? String(rawInn).trim() : null;
            }

            if (compTasksRes.ok && compTasksRes.status !== 204) {
                const compTasksData = (await compTasksRes.json()) as { _embedded?: { tasks?: RawTask[] } };
                companyTasks = this.parseTasks(compTasksData._embedded?.tasks || []);
            }
        }

        // 4. Собираем заметки сделки и привязанных контактов (для переписки)
        const rawNotesMap = new Map<number, RawNote>();

        if (leadNotesRes.ok && leadNotesRes.status !== 204) {
            const data = (await leadNotesRes.json()) as { _embedded?: { notes?: RawNote[] } };
            for (const n of data._embedded?.notes || []) {
                rawNotesMap.set(n.id, n);
            }
        }

        const contactIds = (lead._embedded?.contacts || []).map((c) => c.id);
        if (contactIds.length > 0) {
            const contactNotesResponses = await Promise.all(
                contactIds.map((cid) =>
                    fetch(`/api/v4/contacts/${cid}/notes?limit=${aiNotesLimit}&order[created_at]=desc`)
                )
            );
            for (const res of contactNotesResponses) {
                if (res.ok && res.status !== 204) {
                    const data = (await res.json()) as { _embedded?: { notes?: RawNote[] } };
                    for (const n of data._embedded?.notes || []) {
                        rawNotesMap.set(n.id, n);
                    }
                }
            }
        }

        // Сортируем от старых к новым и разделяем на Примечания и Почту
        const sortedRawNotes = Array.from(rawNotesMap.values()).sort(
            (a, b) => a.created_at - b.created_at
        );

        const notes: DealNoteItem[] = [];
        const emails: DealNoteItem[] = [];

        for (const n of sortedRawNotes) {
            const dateStr = new Date(n.created_at * 1000).toLocaleString('ru-RU');

            if (n.note_type === 'amomail_message' || n.note_type === 'mail_message') {
                const emailText = this.formatEmailText(n);
                if (emailText) {
                    emails.push({ date: dateStr, type: n.note_type, text: emailText });
                }
            } else if (n.note_type === 'common') {
                const noteText = this.formatCommonNoteText(n);
                if (noteText) {
                    notes.push({ date: dateStr, type: n.note_type, text: noteText });
                }
            }
        }

        // 5. Задачи по сделке
        let tasks: DealTaskItem[] = [];
        if (tasksRes.ok && tasksRes.status !== 204) {
            const tasksData = (await tasksRes.json()) as { _embedded?: { tasks?: RawTask[] } };
            tasks = this.parseTasks(tasksData._embedded?.tasks || []);
        }

        // 6. Текущий статус и связанные сделки компании из локальной БД
        const indexes = buildClientIndexes(allClients);
        const existingClient = indexes.byLeadId.get(leadId) || null;
        const currentStatus = existingClient?.status || 'new';

        const otherCompanyDeals: DealAnalysisContext['otherCompanyDeals'] = [];
        if (existingClient) {
            const groupKey = getCompanyGroupKey(existingClient);
            if (groupKey) {
                const related = indexes.byCompany.get(groupKey) || [];
                for (const rel of related) {
                    if (rel.leadId !== leadId) {
                        otherCompanyDeals.push({
                            name: rel.name,
                            funnel: rel.directionAndFunnel,
                            status: rel.status
                        });
                    }
                }
            }
        }

        const resolvedInn = companyInn || existingClient?.originalCompanyINN || null;
        const kodeksStatus = await this.kodeksStorage.getByInn(resolvedInn);

        return {
            leadId,
            leadName: lead.name,
            price: lead.price || 0,
            pipelineAndStage,
            currentStatus,
            customFields: [],
            companyName: companyName || existingClient?.originalCompanyName || null,
            companyInn: resolvedInn,
            kodeksStatus,
            otherCompanyDeals,
            tasks,
            notes: notes.slice(-aiMaxContextNotes),
            emails: emails.slice(-aiMaxContextNotes),
            companyTasks
        };
    }

    private parseTasks(rawTasks: RawTask[]): DealTaskItem[] {
        return [...rawTasks]
            .sort((a, b) => a.complete_till - b.complete_till)
            .map((t) => {
                let resultText: string | null = null;
                if (t.result && !Array.isArray(t.result) && typeof t.result === 'object') {
                    const rawRes = (t.result as { text?: string }).text;
                    if (rawRes && rawRes.trim()) {
                        resultText = rawRes.replace(/\s+/g, ' ').trim();
                    }
                }

                return {
                    dueDate: new Date(t.complete_till * 1000).toLocaleString('ru-RU'),
                    text: (t.text || 'Задача без описания').replace(/\s+/g, ' ').trim(),
                    isCompleted: t.is_completed,
                    resultText
                };
            });
    }

    private formatEmailText(note: RawNote): string | null {
        const p = note.params || {};
        const dir = p.income ? 'Входящее письмо' : 'Исходящее письмо';
        const subject = p.subject ? ` [Тема: ${p.subject}]` : '';
        const summary = (p.content_summary || p.text || '')
            .replace(/[-_=]{4,}/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        if (!summary && !subject) return null;
        return summary ? `${dir}${subject}: ${summary}` : `${dir}${subject}`;
    }

    private formatCommonNoteText(note: RawNote): string | null {
        const text = note.params?.text;
        return text ? text.replace(/\s+/g, ' ').trim() : null;
    }
}
