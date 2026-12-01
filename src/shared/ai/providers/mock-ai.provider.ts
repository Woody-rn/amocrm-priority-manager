import type { AiPromptPair, AiRawAnalysisResult, IAiProvider } from '../types';

export class MockAiProvider implements IAiProvider {
    readonly name = 'Mock AI Provider';

    async analyze(_prompts: AiPromptPair): Promise<AiRawAnalysisResult> {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return {
            score: 82,
            recommendedStatus: 'hot',
            description:
                'Тестовый анализ (Mock): включите реальный провайдер (например, Mistral AI) и укажите API-ключ на вкладке «Настройки».'
        };
    }
}
