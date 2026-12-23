import type { AiProviderType } from '../settings';

export interface AiPresetConfig {
    id: AiProviderType;
    label: string;
    baseUrl: string;
    defaultModel: string;
    requiresKey: boolean;
}

export const AI_PRESETS: Record<AiProviderType, AiPresetConfig> = {
    google: {
        id: 'google',
        label: 'Google AI (бесплатно через браузер)',
        baseUrl: 'google-ai-mode',
        defaultModel: 'Google AI Mode',
        requiresKey: false
    },
    gigachat: {
        id: 'gigachat',
        label: 'GigaChat (Сбер)',
        baseUrl: 'https://api.giga.chat/v1',
        defaultModel: 'GigaChat-3-Ultra',
        requiresKey: true
    },
    mock: {
        id: 'mock',
        label: 'Тестовый режим (Mock без API)',
        baseUrl: '',
        defaultModel: 'mock-v1',
        requiresKey: false
    }
};