import { type AiProviderType, DEFAULT_AI_SYSTEM_PROMPT, SettingsService } from '../../shared/settings';
import { AI_PRESETS } from '../../shared/ai/presets';
import { getIcon } from '../../shared/icons';
import { showOptionsToast } from './toast';

export function autoResizeAiPrompt(): void {
    const el = document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement | null;
    if (!el || el.offsetParent === null) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(260, el.scrollHeight + 4)}px`;
}

export function syncAiProviderFields(provider: AiProviderType): void {
    const isGigaChat = provider === 'gigachat';
    ['aiApiKeyInput', 'aiBaseUrlInput', 'aiModelInput'].forEach((id) => {
        const field = document.getElementById(id)?.closest<HTMLElement>('.options-field');
        if (field) {
            field.style.display = isGigaChat ? 'block' : 'none';
        }
    });
}

export function setupAiSettingsSection(settingsService: SettingsService): void {
    const saveAiSettings = async (): Promise<void> => {
        const provider = (document.getElementById('aiProviderSelect') as HTMLSelectElement).value as AiProviderType;
        const apiKey = (document.getElementById('aiApiKeyInput') as HTMLInputElement).value.trim();
        const baseUrl = (document.getElementById('aiBaseUrlInput') as HTMLInputElement).value.trim();
        const model = (document.getElementById('aiModelInput') as HTMLInputElement).value.trim();
        const promptVal = (document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement).value.trim();

        await settingsService.saveSettings({
            aiProvider: provider,
            aiApiKey: apiKey,
            aiBaseUrl: baseUrl,
            aiModel: model,
            aiSystemPrompt: promptVal || DEFAULT_AI_SYSTEM_PROMPT
        });

        showOptionsToast('Настройки ИИ-ассистента сохранены');
    };

    const testAiConnection = async (): Promise<void> => {
        const btn = document.getElementById('testAiConnectionBtn') as HTMLButtonElement;
        const provider = (document.getElementById('aiProviderSelect') as HTMLSelectElement).value as AiProviderType;
        const apiKey = (document.getElementById('aiApiKeyInput') as HTMLInputElement).value.trim();
        const preset = AI_PRESETS[provider];
        const baseUrl =
            provider === 'google'
                ? preset.baseUrl
                : (document.getElementById('aiBaseUrlInput') as HTMLInputElement).value.trim();
        const model =
            provider === 'google'
                ? preset.defaultModel
                : (document.getElementById('aiModelInput') as HTMLInputElement).value.trim();

        if (provider === 'mock') {
            showOptionsToast('Тестовый режим Mock активен');
            return;
        }

        btn.disabled = true;
        btn.innerHTML = `${getIcon('loading', 15)} Проверка...`;

        try {
            const response = (await chrome.runtime.sendMessage({
                action: 'aiChatCompletion',
                payload: {
                    baseUrl,
                    apiKey,
                    model,
                    systemPrompt: 'Ты помощник проверки связи.',
                    userPrompt: 'Ответь одним словом: ОК'
                }
            })) as { success: boolean; content?: string; error?: string };

            if (response?.success) {
                showOptionsToast(`Успешно! Модель ${model} ответила: "${response.content}"`);
            } else {
                alert(`❌ Ошибка подключения: ${response?.error || 'Нет ответа'}`);
            }
        } catch (e) {
            alert(`❌ Ошибка: ${(e as Error).message}`);
        } finally {
            btn.disabled = false;
            btn.innerHTML = `${getIcon('ai', 15)} Проверить подключение`;
        }
    };

    const providerSelect = document.getElementById('aiProviderSelect') as HTMLSelectElement | null;
    if (providerSelect) {
        syncAiProviderFields(providerSelect.value as AiProviderType);
    }

    providerSelect?.addEventListener('change', (e) => {
        const selected = (e.target as HTMLSelectElement).value as AiProviderType;
        const preset = AI_PRESETS[selected];
        if (preset) {
            const urlInput = document.getElementById('aiBaseUrlInput') as HTMLInputElement;
            const modelInput = document.getElementById('aiModelInput') as HTMLInputElement;
            if (urlInput) urlInput.value = preset.baseUrl;
            if (modelInput) modelInput.value = preset.defaultModel;
        }
        syncAiProviderFields(selected);
    });

    document.getElementById('saveAiSettingsBtn')?.addEventListener('click', () => void saveAiSettings());
    document.getElementById('testAiConnectionBtn')?.addEventListener('click', () => void testAiConnection());

    document.getElementById('aiSystemPromptInput')?.addEventListener('input', () => {
        autoResizeAiPrompt();
    });

    document.getElementById('resetAiPromptBtn')?.addEventListener('click', () => {
        const aiPromptInput = document.getElementById('aiSystemPromptInput') as HTMLTextAreaElement | null;
        if (aiPromptInput) {
            aiPromptInput.value = DEFAULT_AI_SYSTEM_PROMPT;
            autoResizeAiPrompt();
        }
    });
}
