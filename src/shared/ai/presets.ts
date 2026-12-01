import type { AiProviderType } from '../settings';

export interface AiPresetConfig {
    id: AiProviderType;
    label: string;
    baseUrl: string;
    defaultModel: string;
    requiresKey: boolean;
}

export const AI_PRESETS: Record<AiProviderType, AiPresetConfig> = {
    gigachat: {
        id: 'gigachat',
        label: 'GigaChat (Сбер)',
        baseUrl: 'https://giga.chat',
        defaultModel: 'GigaChat-2',
        requiresKey: true
    },
    mistral: {
        id: 'mistral',
        label: 'Mistral AI',
        baseUrl: 'https://mistral.ai',
        defaultModel: 'mistral-small-latest',
        requiresKey: true
    },
    openrouter: {
        id: 'openrouter',
        label: 'OpenRouter',
        baseUrl: 'https://openrouter.ai',
        defaultModel: 'openrouter/free',
        requiresKey: true
    },
    custom: {
        id: 'custom',
        label: 'Свой сервер / Ollama / DeepSeek',
        baseUrl: 'http://localhost:11434/v1',
        defaultModel: 'qwen2.5:14b',
        requiresKey: false
    },
    mock: {
        id: 'mock',
        label: 'Тестовый режим (Mock без API)',
        baseUrl: '',
        defaultModel: 'mock-v1',
        requiresKey: false
    }
};