import type { AppSettings } from '../settings';
import type { IAiProvider } from './types';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider';
import { MockAiProvider } from './providers/mock-ai.provider';

export class AiProviderFactory {
    static create(settings: AppSettings): IAiProvider {
        if (settings.aiProvider === 'mock') {
            return new MockAiProvider();
        }

        return new OpenAiCompatibleProvider(
            settings.aiBaseUrl,
            settings.aiApiKey,
            settings.aiModel
        );
    }
}
