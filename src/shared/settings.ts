import { STORAGE_KEYS } from './constants';

export type Theme = 'light' | 'dark' | 'system';
export type AiProviderType = 'google' | 'gigachat' | 'mock';


export const DEFAULT_AI_SYSTEM_PROMPT = `Ты — опытный руководитель отдела продаж B2B (САПР, инженерное и нормативное ПО: nanoCAD, NormaCS).
Твоя задача — проанализировать карточку сделки из amoCRM, историю звонков, примечания менеджера, задачи и данные о компании, чтобы определить реальный приоритет работы и рекомендовать точный статус.

ПРАВИЛА ОЦЕНКИ:
1. Оцени вероятность успешной сделки от 0 до 100 (поле "score"):
   - 80–100: клиент готов покупать, запросил счёт/КП, идёт согласование договора или продление.
   - 50–79: есть интерес, назначено демо/тест, идёт диалог, но решение ещё не принято.
   - 20–49: пассивный интерес, тянет время, переносит звонки без конкретики.
   - 0–19: отказ, использует ПО конкурентов, нецелевой лид, ликвидация или хронический недозвон.
2. Обязательно учитывай связанные сделки компании (если у компании уже есть действующие сделки или были отказы).
3. В поле "description" напиши краткую, деловую выжимку на русском языке (2–4 предложения): что сейчас происходит по сделке, какие риски или зацепки есть, и какое конкретное следующее действие нужно сделать менеджеру.`;

export interface AppSettings {
    baseUrl: string;
    theme: Theme;
    diagnosticsEnabled: boolean;
    statusesEnabled: boolean;
    highlightOpacity: number;
    syncIntervalHours: number;
    aiProvider: AiProviderType;
    aiBaseUrl: string;
    aiApiKey: string;
    aiModel: string;
    aiSystemPrompt: string;
    kodeksAutoSyncEnabled: boolean;
    kodeksAutoSyncTime: string;
}

const DEFAULT_SETTINGS: AppSettings = {
    baseUrl: '',
    theme: 'system',
    diagnosticsEnabled: false,
    statusesEnabled: true,
    highlightOpacity: 0.15,
    syncIntervalHours: 12,
    aiProvider: 'gigachat',
    aiBaseUrl: 'https://giga.chat',
    aiApiKey: '',
    aiModel: 'GigaChat-3-Ultra',
    aiSystemPrompt: DEFAULT_AI_SYSTEM_PROMPT,
    kodeksAutoSyncEnabled: true,
    kodeksAutoSyncTime: '13:05',
};

export class SettingsService {
    private storage = chrome.storage.local;

    async getSettings(): Promise<AppSettings> {
        const result = await this.storage.get(STORAGE_KEYS.settings);
        const saved = result[STORAGE_KEYS.settings] as Partial<AppSettings> | undefined;
        return { ...DEFAULT_SETTINGS, ...saved };
    }

    async saveSettings(patch: Partial<AppSettings>): Promise<void> {
        const current = await this.getSettings();
        const updated = { ...current, ...patch };

        if (updated.baseUrl) {
            updated.baseUrl = updated.baseUrl.replace(/\/+$/, '');
        }

        if (updated.aiBaseUrl) {
            updated.aiBaseUrl = updated.aiBaseUrl.replace(/\/+$/, '');
        }

        if (typeof updated.highlightOpacity === 'number') {
            updated.highlightOpacity = Math.max(0, Math.min(0.4, updated.highlightOpacity));
        }

        await this.storage.set({ [STORAGE_KEYS.settings]: updated });

        if (patch.diagnosticsEnabled !== undefined) {
            await this.storage.set({
                [STORAGE_KEYS.diagnosticsEnabled]: patch.diagnosticsEnabled
            });
        }
    }
}
