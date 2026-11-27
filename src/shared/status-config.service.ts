import type { ClientStatus, StatusConfig } from './types';
import { STATUS_CONFIG } from './statuses';
import { STORAGE_KEYS } from './constants';

export type CustomStatusColors = Partial<Record<ClientStatus, string>>;

/**
 * Чистая функция для объединения базового конфига статусов с пользовательскими цветами.
 */
export function mergeStatusConfig(
    customColors?: CustomStatusColors | null
): Record<ClientStatus, StatusConfig> {
    const merged = {} as Record<ClientStatus, StatusConfig>;

    for (const key of Object.keys(STATUS_CONFIG) as ClientStatus[]) {
        const base = STATUS_CONFIG[key];
        const customColor = customColors?.[key];

        merged[key] = customColor && /^#[0-9a-fA-F]{6}$/.test(customColor)
            ? { ...base, color: customColor.toLowerCase() }
            : { ...base };
    }

    return merged;
}

/**
 * Сервис управления пользовательскими цветами статусов (SRP).
 * Хранит в storage только переопределённые пользователем цвета.
 */
export class StatusConfigService {
    private storage = chrome.storage.local;

    async getCustomColors(): Promise<CustomStatusColors> {
        const result = await this.storage.get(STORAGE_KEYS.customStatusColors);
        return (result[STORAGE_KEYS.customStatusColors] as CustomStatusColors) || {};
    }

    async saveCustomColors(colors: CustomStatusColors): Promise<void> {
        const cleaned: CustomStatusColors = {};

        for (const [key, value] of Object.entries(colors) as [ClientStatus, string | undefined][]) {
            const defaultColor = STATUS_CONFIG[key]?.color.toLowerCase();
            if (value && /^#[0-9a-fA-F]{6}$/.test(value) && value.toLowerCase() !== defaultColor) {
                cleaned[key] = value.toLowerCase();
            }
        }

        await this.storage.set({ [STORAGE_KEYS.customStatusColors]: cleaned });
    }

    async getConfig(): Promise<Record<ClientStatus, StatusConfig>> {
        const customColors = await this.getCustomColors();
        return mergeStatusConfig(customColors);
    }
}
