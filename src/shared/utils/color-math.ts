// ====COLOR MATH (WCAG 2.1)==================================

export interface RGB {
    r: number; // 0..255
    g: number; // 0..255
    b: number; // 0..255
}

export interface HSL {
    h: number; // 0..360
    s: number; // 0..100
    l: number; // 0..100
}

export type WcagLevel = 'AAA' | 'AA' | 'LOW';

export interface ContrastEvaluation {
    ratio: number;
    level: WcagLevel;
    textColor: '#18181b' | '#ffffff';
}

const DARK_TEXT = '#18181b';
const LIGHT_TEXT = '#ffffff';

const LIGHT_CARD_BG = '#ffffff';
const DARK_CARD_BG = '#2d2d2d';

// ====PARSING & FORMATTING===================================

export function normalizeHex(hex: string): string | null {
    const clean = hex.replace('#', '').trim();
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        const expanded = clean
            .split('')
            .map((ch) => ch + ch)
            .join('');
        return `#${expanded.toLowerCase()}`;
    }
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return `#${clean.toLowerCase()}`;
    }
    return null;
}

export function hexToRgb(hex: string): RGB | null {
    const normalized = normalizeHex(hex);
    if (!normalized) return null;
    const raw = normalized.slice(1);
    return {
        r: parseInt(raw.substring(0, 2), 16),
        g: parseInt(raw.substring(2, 4), 16),
        b: parseInt(raw.substring(4, 6), 16)
    };
}

export function rgbToHex({ r, g, b }: RGB): string {
    const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

export function hexToRgba(hex: string, alpha: number): string {
    const rgb = hexToRgb(hex);
    if (!rgb) return hex;
    const clampedAlpha = Math.max(0, Math.min(1, alpha));
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clampedAlpha})`;
}

// ====RGB <-> HSL============================================

export function rgbToHsl({ r, g, b }: RGB): HSL {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;

    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const delta = max - min;

    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (delta !== 0) {
        s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);

        switch (max) {
            case rn:
                h = (gn - bn) / delta + (gn < bn ? 6 : 0);
                break;
            case gn:
                h = (bn - rn) / delta + 2;
                break;
            case bn:
                h = (rn - gn) / delta + 4;
                break;
        }
        h *= 60;
    }

    return {
        h: Math.round(h * 10) / 10,
        s: Math.round(s * 1000) / 10,
        l: Math.round(l * 1000) / 10
    };
}

export function hslToRgb({ h, s, l }: HSL): RGB {
    const hn = ((h % 360) + 360) % 360;
    const sn = Math.max(0, Math.min(100, s)) / 100;
    const ln = Math.max(0, Math.min(100, l)) / 100;

    const c = (1 - Math.abs(2 * ln - 1)) * sn;
    const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
    const m = ln - c / 2;

    let r1 = 0;
    let g1 = 0;
    let b1 = 0;

    if (hn < 60) {
        r1 = c;
        g1 = x;
    } else if (hn < 120) {
        r1 = x;
        g1 = c;
    } else if (hn < 180) {
        g1 = c;
        b1 = x;
    } else if (hn < 240) {
        g1 = x;
        b1 = c;
    } else if (hn < 300) {
        r1 = x;
        b1 = c;
    } else {
        r1 = c;
        b1 = x;
    }

    return {
        r: Math.round((r1 + m) * 255),
        g: Math.round((g1 + m) * 255),
        b: Math.round((b1 + m) * 255)
    };
}

export function hexToHsl(hex: string): HSL | null {
    const rgb = hexToRgb(hex);
    return rgb ? rgbToHsl(rgb) : null;
}

export function hslToHex(hsl: HSL): string {
    return rgbToHex(hslToRgb(hsl));
}

// ====WCAG 2.1 LUMINANCE & CONTRAST==========================

/**
 * Линеаризация канала sRGB (гамма-коррекция по спецификации W3C WCAG 2.1).
 */
function linearizeChannel(channel8Bit: number): number {
    const srgb = channel8Bit / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

/**
 * Относительная физическая яркость цвета L ∈ [0, 1] по стандарту WCAG 2.1.
 */
export function getRelativeLuminance(hex: string): number {
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;

    const r = linearizeChannel(rgb.r);
    const g = linearizeChannel(rgb.g);
    const b = linearizeChannel(rgb.b);

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Коэффициент контрастности CR = (L1 + 0.05) / (L2 + 0.05) ∈.
 */
export function getContrastRatio(hexA: string, hexB: string): number {
    const lumA = getRelativeLuminance(hexA);
    const lumB = getRelativeLuminance(hexB);
    const lighter = Math.max(lumA, lumB);
    const darker = Math.min(lumA, lumB);
    return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Выбирает максимально контрастный цвет текста (#18181b или #ffffff)
 * для сплошного бейджа заданного цвета.
 */
export function getAccessibleTextColor(bgHex: string): '#18181b' | '#ffffff' {
    const darkContrast = getContrastRatio(bgHex, DARK_TEXT);
    const lightContrast = getContrastRatio(bgHex, LIGHT_TEXT);
    return darkContrast >= lightContrast ? DARK_TEXT : LIGHT_TEXT;
}

/**
 * Полная оценка читаемости сплошного бейджа (уровень WCAG AA / AAA и точный CR).
 */
export function evaluateBadgeContrast(bgHex: string): ContrastEvaluation {
    const textColor = getAccessibleTextColor(bgHex);
    const ratio = getContrastRatio(bgHex, textColor);
    const rounded = Math.round(ratio * 10) / 10;

    let level: WcagLevel = 'LOW';
    if (rounded >= 7.0) {
        level = 'AAA';
    } else if (rounded >= 4.5) {
        level = 'AA';
    }

    return {
        ratio: rounded,
        level,
        textColor
    };
}

/**
 * Умная HSL-коррекция оттенка для текста и иконок на полупрозрачной подложке:
 * сохраняет Hue (без превращения жёлтого в грязно-болотный) и корректирует Lightness
 * до достижения контраста >= minContrast относительно фона карточки.
 */
export function getAccessibleAccentColor(
    hex: string,
    isDarkTheme: boolean = false,
    minContrast: number = 4.5
): string {
    const normalized = normalizeHex(hex);
    if (!normalized) return hex;

    const surfaceBg = isDarkTheme ? DARK_CARD_BG : LIGHT_CARD_BG;
    if (getContrastRatio(normalized, surfaceBg) >= minContrast) {
        return normalized;
    }

    const hsl = hexToHsl(normalized);
    if (!hsl) return normalized;

    // В светлой теме затемняем Lightness, в тёмной — осветляем
    const step = isDarkTheme ? 2 : -2;
    let currentL = hsl.l;
    let candidate = normalized;

    while (currentL >= 8 && currentL <= 94) {
        currentL += step;
        candidate = hslToHex({
            h: hsl.h,
            s: hsl.s,
            l: currentL
        });

        if (getContrastRatio(candidate, surfaceBg) >= minContrast) {
            return candidate;
        }
    }

    return candidate;
}
