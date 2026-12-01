import type { ClientStatus } from '../../types';
import type { AiPromptPair, AiRawAnalysisResult, IAiProvider } from '../types';
import { STATUS_CONFIG } from '../../statuses';

export class OpenAiCompatibleProvider implements IAiProvider {
    readonly name = 'OpenAI-Compatible LLM';

    constructor(
        private baseUrl: string,
        private apiKey: string,
        private model: string
    ) {}

    async analyze(prompts: AiPromptPair): Promise<AiRawAnalysisResult> {
        if (!this.baseUrl) {
            throw new Error('Не указан URL API нейросети в настройках расширения.');
        }

        // Отправляем запрос через Service Worker (background.ts), чтобы обойти CORS страницы amoCRM
        const response = (await chrome.runtime.sendMessage({
            action: 'aiChatCompletion',
            payload: {
                baseUrl: this.baseUrl,
                apiKey: this.apiKey,
                model: this.model,
                systemPrompt: prompts.systemPrompt,
                userPrompt: prompts.userPrompt
            }
        })) as { success: boolean; content?: string; error?: string };

        if (!response || !response.success || !response.content) {
            throw new Error(response?.error || 'Пустой ответ от нейросети');
        }

        return this.parseJsonResponse(response.content);
    }

    private parseJsonResponse(rawText: string): AiRawAnalysisResult {
        const cleaned = rawText
            .replace(/^```(?:json)?\s*/i, '')
            .replace(/\s*```$/i, '')
            .trim();

        const jsonMatch = cleaned.match(/\{[\s\S]*}/);
        if (!jsonMatch) {
            throw new Error('Нейросеть вернула ответ не в формате JSON.');
        }

        const [rawJson] = jsonMatch;
        const parsed = JSON.parse(rawJson) as {
            score?: number;
            recommendedStatus?: string;
            description?: string;
        };

        const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 0)));
        const rawStatus = String(parsed.recommendedStatus || 'unclear') as ClientStatus;
        const recommendedStatus: ClientStatus =
            rawStatus in STATUS_CONFIG ? rawStatus : 'unclear';

        const description =
            String(parsed.description || '').trim() || 'Нейросеть не предоставила текстовое описание.';

        return {
            score,
            recommendedStatus,
            description
        };
    }
}
