import type { AiAnalyzeRequest, AiAnalyzeResponse, AiPromptPair, DealAnalysisContext } from './types';
import { DealContextCollector } from './deal-context.collector';
import { DealPromptBuilder } from './deal-prompt.builder';
import { AiProviderFactory } from './ai-provider.factory';
import { SettingsService, DEFAULT_AI_SYSTEM_PROMPT } from '../settings';
import { StatusConfigService } from '../status-config.service';
import { STORAGE_KEYS } from '../constants';
import { STATUS_ORDER } from '../statuses';

export class DealAnalysisService {
    private collector = new DealContextCollector();
    private promptBuilder = new DealPromptBuilder();
    private settingsService = new SettingsService();
    private statusConfigService = new StatusConfigService();

    /**
     * Собирает данные из amoCRM и формирует промпты БЕЗ отправки в нейросеть (для предпросмотра разработчика).
     */
    async previewPrompts(leadId: string): Promise<{ context: DealAnalysisContext; prompts: AiPromptPair }> {
        const [settings, statusConfig, profileRes] = await Promise.all([
            this.settingsService.getSettings(),
            this.statusConfigService.getConfig(),
            chrome.storage.local.get(STORAGE_KEYS.highlightedStatuses)
        ]);

        const allowedStatuses =
            (profileRes[STORAGE_KEYS.highlightedStatuses] as string[]) || [...STATUS_ORDER];

        const context = await this.collector.collect(leadId);
        const prompts = this.promptBuilder.build(
            context,
            statusConfig,
            allowedStatuses,
            settings.aiSystemPrompt || DEFAULT_AI_SYSTEM_PROMPT
        );

        return { context, prompts };
    }

    async analyze(request: AiAnalyzeRequest): Promise<AiAnalyzeResponse> {
        try {
            const settings = await this.settingsService.getSettings();

            if (settings.aiProvider === 'gigachat' && !settings.aiApiKey.trim()) {
                return {
                    success: false,
                    error: 'Не указан API-ключ нейросети. Откройте Настройки расширения и вставьте ключ.'
                };
            }

            const { context, prompts } = await this.previewPrompts(request.leadId);

            // Логируем в консоль разработчика при включённой диагностике
            if (settings.diagnosticsEnabled) {
                console.group(`🤖 [AI Analyze] Запрос по сделке #${request.leadId}`);
                console.log('1. Собранный контекст из amoCRM:', context);
                console.log('2. System Prompt:', prompts.systemPrompt);
                console.log('3. User Prompt:', prompts.userPrompt);
                console.groupEnd();
            }

            const provider = AiProviderFactory.create(settings);
            const result = await provider.analyze(prompts);

            return {
                success: true,
                data: {
                    leadId: request.leadId,
                    aiScore: result.score,
                    aiRecommendedStatus: result.recommendedStatus,
                    description: result.description,
                    aiLastAnalyzedAt: new Date().toISOString()
                }
            };
        } catch (e) {
            return {
                success: false,
                error: (e as Error).message || 'Неизвестная ошибка ИИ-анализа'
            };
        }
    }
}
