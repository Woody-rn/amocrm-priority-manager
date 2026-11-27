import type { ClientStatus } from './types';
import type { CustomStatusColors } from './status-config.service';
import { STATUS_CONFIG } from './statuses';
import { hexToHsl, hslToHex, normalizeHex } from './utils/color-math';

export type PalettePresetId = 'standard' | 'pastel' | 'highContrast' | 'okabeIto';

export interface PalettePreset {
    id: PalettePresetId;
    label: string;
    description: string;
    colors: CustomStatusColors;
}

export const PALETTE_PRESETS: PalettePreset[] = [
    {
        id: 'standard',
        label: 'Стандартная',
        description: 'Классическая палитра расширения по умолчанию',
        colors: {}
    },
    {
        id: 'pastel',
        label: 'Мягкая пастель',
        description: 'Приглушённые тона, не утомляющие глаза при длительной работе',
        colors: {
            new: '#f48fb1',
            hot: '#81c784',
            warm: '#ffe082',
            active: '#ce93d8',
            renewal: '#80cbc4',
            cold_competitor_software: '#90caf9',
            cold_competitor_dealer: '#9fa8da',
            cold_refusal_demo: '#80deea',
            cold_refusal_start: '#b0bec5',
            passive: '#a5d6a7',
            unclear: '#e0e0e0',
            dead: '#bcaaa4',
            not_target: '#b0bec5',
            wild: '#b3e5fc',
            unknown: '#cfd8dc'
        }
    },
    {
        id: 'highContrast',
        label: 'Высокий контраст',
        description: 'Максимальная читаемость на мониторах с низкой контрастностью',
        colors: {
            new: '#c2185b',
            hot: '#1b5e20',
            warm: '#ffd600',
            active: '#4a148c',
            renewal: '#004d40',
            cold_competitor_software: '#0d47a1',
            cold_competitor_dealer: '#1a237e',
            cold_refusal_demo: '#01579b',
            cold_refusal_start: '#263238',
            passive: '#006064',
            unclear: '#f5f5f5',
            dead: '#212121',
            not_target: '#b71c1c',
            wild: '#0091ea',
            unknown: '#424242'
        }
    },
    {
        id: 'okabeIto',
        label: 'Colorblind-safe',
        description: 'Универсальная палитра Okabe-Ito для всех типов цветовосприятия',
        colors: {
            new: '#cc79a7',                      // Красновато-пурпурный
            hot: '#009e73',                      // Сине-зелёный
            warm: '#f0e442',                     // Контрастный жёлтый
            active: '#0072b2',                   // Глубокий синий
            renewal: '#56b4e9',                  // Небесно-голубой
            cold_competitor_software: '#4682b4', // Стальной синий
            cold_competitor_dealer: '#5f9ea0',   // Серо-бирюзовый
            cold_refusal_demo: '#6495ed',        // Васильковый
            cold_refusal_start: '#708090',       // Сланцевый
            passive: '#e69f00',                  // Янтарно-оранжевый
            unclear: '#e5e7eb',                  // Светло-серый
            dead: '#4b5563',                     // Тёмный графит
            not_target: '#d55e00',               // Киноварь (vermillion)
            wild: '#56b4e9',
            unknown: '#6b7280'
        }
    }
];

/**
 * Генерирует гармоничную градацию оттенков в пространстве HSL для группы статусов
 * на основе выбранного базового цвета.
 */
export function generateHarmoniousGroupShades(
    baseHex: string,
    statuses: ClientStatus[]
): Record<ClientStatus, string> {
    const result = {} as Record<ClientStatus, string>;
    if (statuses.length === 0) return result;

    const normalized = normalizeHex(baseHex) || '#2196f3';
    const baseHsl = hexToHsl(normalized) || { h: 207, s: 82, l: 54 };

    if (statuses.length === 1) {
        result[statuses[0]] = normalized;
        return result;
    }

    const total = statuses.length;
    // Распределяем светлоту в комфортном диапазоне [36% .. 66%] и слегка сдвигаем тон (±18°)
    const minL = Math.max(30, Math.min(42, baseHsl.l - 14));
    const maxL = Math.min(72, Math.max(62, baseHsl.l + 16));

    statuses.forEach((status, idx) => {
        const progress = idx / (total - 1); // 0..1
        const hueShift = (progress - 0.5) * 28; // -14° .. +14°
        const lightness = minL + progress * (maxL - minL);
        const saturation = Math.max(35, Math.min(92, baseHsl.s + (0.5 - progress) * 10));

        result[status] = hslToHex({
            h: baseHsl.h + hueShift,
            s: saturation,
            l: lightness
        });
    });

    return result;
}

/**
 * Определяет, соответствует ли текущая конфигурация цветов одному из пресетов.
 */
export function detectActivePreset(customColors: CustomStatusColors): PalettePresetId | null {
    const allStatuses = Object.keys(STATUS_CONFIG) as ClientStatus[];

    for (const preset of PALETTE_PRESETS) {
        const isMatch = allStatuses.every((status) => {
            const expected = (preset.colors[status] || STATUS_CONFIG[status].color).toLowerCase();
            const actual = (customColors[status] || STATUS_CONFIG[status].color).toLowerCase();
            return expected === actual;
        });

        if (isMatch) return preset.id;
    }

    return null;
}
