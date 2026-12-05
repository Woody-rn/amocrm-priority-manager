import type { ClientStatus, StatusConfig } from '../types';
import type { AiPromptPair, DealAnalysisContext, DealTaskItem } from './types';
import { STATUS_ORDER } from '../statuses';
import { DEFAULT_AI_SYSTEM_PROMPT } from '../settings';

export class DealPromptBuilder {
    build(
        context: DealAnalysisContext,
        statusConfig: Record<ClientStatus, StatusConfig>,
        allowedStatuses: string[],
        customSystemPrompt?: string
    ): AiPromptPair {
        const availableStatuses = STATUS_ORDER.filter(
            (st) => statusConfig[st]?.savable && allowedStatuses.includes(st)
        );

        const statusDictionary = availableStatuses
            .map((st) => {
                const cfg = statusConfig[st];
                return `- "${st}" (${cfg.fullLabel}): ${cfg.description}`;
            })
            .join('\n');

        const baseInstruction = (customSystemPrompt || DEFAULT_AI_SYSTEM_PROMPT).trim();

        const systemPrompt = `${baseInstruction}

ДОСТУПНЫЕ СТАТУСЫ (выбери строго ОДИН ключ из списка ниже):
${statusDictionary}

ФОРМАТ ОТВЕТА:
Верни ТОЛЬКО валидный JSON-объект без markdown-обёрток и лишнего текста:
{
  "score": 75,
  "recommendedStatus": "warm",
  "description": "Краткий анализ ситуации и рекомендация следующего шага."
}`;

        const relatedText =
            context.otherCompanyDeals.length > 0
                ? context.otherCompanyDeals
                    .map((d) => `- ${d.name} (${d.funnel || 'без воронки'}) — статус: ${d.status}`)
                    .join('\n')
                : 'Других сделок по этой компании в базе нет.';

        const dealTasksText = this.formatTasksBlock(
            context.tasks,
            'Задач по сделке нет.'
        );

        const notesText =
            context.notes.length > 0
                ? context.notes.map((n) => `[${n.date}] ${n.text}`).join('\n')
                : 'Примечаний по сделке нет.';

        const sections: string[] = [
            `ДАННЫЕ ПО СДЕЛКЕ #${context.leadId}:
- Название сделки: ${context.leadName}
- Бюджет: ${context.price} руб.
- Воронка и этап: ${context.pipelineAndStage}
- Текущий статус в расширении: ${context.currentStatus}
- Компания в CRM: ${context.companyName || 'Не привязана'}
- ИНН компании: ${context.companyInn || 'Не указан'}`,

            `ДРУГИЕ СДЕЛКИ ЭТОЙ КОМПАНИИ:\n${relatedText}`,


            `1. ЗАДАЧИ И ИТОГИ ПО СДЕЛКЕ:\n${dealTasksText}`,

            `2. ПРИМЕЧАНИЯ ПО СДЕЛКЕ:\n${notesText}`
        ];

        if (context.kodeksStatus) {
            const ks = context.kodeksStatus;
            const stateMap: Record<string, string> = {
                free: 'Свободна для закрепления (ТЭ)',
                assigned_other: 'Закреплена за другим дилером / действующий клиент конкурента (ТЭ)',
                assigned_us: 'Закреплена за нашей компанией (ООО «ИнфоИндастри»)',
                stop_list: 'В стоп-листе (пауза после прошлого закрепления до даты till, скоро освободится)',
                not_found: 'Не найдена в базах Кодекс'
            };
            const tillPart = ks.till ? ` | Действует до: ${ks.till}` : '';
            const dealerPart = ks.partnerName ? ` | Дилер: ${ks.partnerName}` : '';
            sections.push(
                `СТАТУС ЗАКРЕПЛЕНИЯ В СИСТЕМЕ КОДЕКС (ТЭ):\n- Статус: ${stateMap[ks.state] || ks.rawText}${dealerPart}${tillPart}\n- Подробно: ${ks.rawText}`
            );
        }

        // 3. Почта (добавляем блок, если есть переписка)
        if (context.emails.length > 0) {
            const emailsText = context.emails.map((e) => `[${e.date}] ${e.text}`).join('\n');
            sections.push(`3. ПОЧТОВАЯ ПЕРЕПИСКА:\n${emailsText}`);
        }

        // 4. Задачи по компании целиком (как дополнительная информация к анализу)
        if (context.companyTasks.length > 0) {
            const companyTasksText = this.formatTasksBlock(context.companyTasks, '');
            sections.push(
                `4. ДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ (ЗАДАЧИ И ИТОГИ ПО КОМПАНИИ):\n${companyTasksText}`
            );
        }

        return {
            systemPrompt,
            userPrompt: sections.join('\n\n')
        };
    }

    private formatTasksBlock(tasks: DealTaskItem[], emptyFallback: string): string {
        if (tasks.length === 0) return emptyFallback;

        return tasks
            .map((t) => {
                const statusLabel = t.isCompleted ? 'Выполнена' : 'Активна';
                const resultPart = t.resultText ? `\n  → Итог задачи: ${t.resultText}` : '';
                return `[${statusLabel} до ${t.dueDate}] ${t.text}${resultPart}`;
            })
            .join('\n');
    }
}
