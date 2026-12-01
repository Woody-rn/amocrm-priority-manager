import { STORAGE_KEYS } from './constants';

export type Theme = 'light' | 'dark' | 'system';

export interface AppSettings {
    baseUrl: string;
    theme: Theme;
    diagnosticsEnabled: boolean;
    highlightOpacity: number;
    syncIntervalHours: number;
}

const DEFAULT_SETTINGS: AppSettings = {
    baseUrl: '',
    theme: 'system',
    diagnosticsEnabled: false,
    highlightOpacity: 0.15,
    syncIntervalHours: 12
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

    async ensureBaseUrl(origin: string): Promise<void> {
        const settings = await this.getSettings();
        if (!settings.baseUrl) {
            await this.saveSettings({ baseUrl: origin });
        }
    }
}
