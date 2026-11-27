import {
    AlertTriangle,
    ArrowRight,
    Ban,
    BarChart2,
    Bot,
    Building2,
    Check,
    CheckCircle2,
    Cherry,
    ChevronDown,
    ChevronRight,
    Clock,
    Cloud,
    createElement,
    Download,
    ExternalLink,
    Flame,
    HelpCircle,
    type IconNode,
    Info,
    LayoutDashboard,
    Link,
    Loader2,
    LogOut,
    PhoneOff,
    RefreshCw,
    RotateCcw,
    Save,
    Search,
    Settings,
    SlidersHorizontal,
    Snowflake,
    Sparkles,
    Star,
    Sun,
    Swords,
    Tag,
    Trash2,
    TrendingDown,
    TrendingUp,
    Upload,
    Users,
    X
} from 'lucide';
import type { StatusConfig } from './types';

const ICONS = {
    // Статусы клиентов (15)
    statusNew: Sparkles,
    statusHot: Flame,
    statusWarm: Sun,
    statusActive: Star,
    statusRenewal: RefreshCw,
    statusColdSoftware: Swords,
    statusColdDealer: Tag,
    statusColdDemo: TrendingDown,
    statusColdStart: Snowflake,
    statusPassive: Clock,
    statusUnclear: HelpCircle,
    statusDead: PhoneOff,
    statusNotTarget: Ban,
    statusWild: Cherry,
    statusUnknown: HelpCircle,

    // UI и навигация
    ai: Bot,
    bot: Bot,
    search: Search,
    users: Users,
    analytics: TrendingUp,
    chart: BarChart2,
    panel: LayoutDashboard,
    settings: Settings,
    columns: SlidersHorizontal,
    info: Info,
    save: Save,
    reset: RotateCcw,
    warning: AlertTriangle,
    close: X,
    chevronDown: ChevronDown,
    chevronRight: ChevronRight,
    arrowRight: ArrowRight,
    link: Link,
    externalLink: ExternalLink,
    building: Building2,
    company: Building2,
    download: Download,
    export: Download,
    upload: Upload,
    import: Upload,
    delete: Trash2,
    trash: Trash2,
    cloud: Cloud,
    check: Check,
    checkCircle: CheckCircle2,
    loading: Loader2,
    logout: LogOut
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

export interface IconOptions {
    size?: number;
    className?: string;
    strokeWidth?: number;
    color?: string;
}

export interface StatusBoxOptions {
    boxSize?: number;
    iconSize?: number;
}

export interface StatusBadgeOptions {
    iconSize?: number;
    fontSize?: number;
}

function normalizeIconOptions(options?: number | IconOptions): IconOptions {
    if (typeof options === 'number') {
        return { size: options };
    }
    return options ?? {};
}

function normalizeBoxOptions(options?: number | StatusBoxOptions): Required<StatusBoxOptions> {
    if (typeof options === 'number') {
        return {
            boxSize: options,
            iconSize: Math.max(12, Math.round(options * 0.6))
        };
    }
    return {
        boxSize: options?.boxSize ?? 22,
        iconSize: options?.iconSize ?? 13
    };
}

export function hexToRgba(hex: string, alpha: number): string {
    const clean = hex.replace('#', '').trim();
    if (clean.length !== 6) return hex;
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isLightHexColor(hex: string): boolean {
    const clean = hex.replace('#', '').trim();
    if (clean.length !== 6) return false;
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.72;
}

function darkenHexColor(hex: string, factor: number): string {
    const clean = hex.replace('#', '').trim();
    if (clean.length !== 6) return hex;
    const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.substring(0, 2), 16) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.substring(2, 4), 16) * factor)));
    const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.substring(4, 6), 16) * factor)));
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function getReadableColor(hex: string): string {
    const lower = hex.toLowerCase();
    if (lower === '#ffeb3b') return '#b58900';
    if (lower === '#e0e0e0') return '#666666';
    if (isLightHexColor(hex)) return darkenHexColor(hex, 0.55);
    return hex;
}

export function createIconElement(name: IconName, options?: number | IconOptions): SVGElement {
    const opts = normalizeIconOptions(options);
    const size = opts.size ?? 14;
    const iconNode = ICONS[name] ?? HelpCircle;

    const svg = createElement(iconNode);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));

    if (opts.strokeWidth) {
        svg.setAttribute('stroke-width', String(opts.strokeWidth));
    }
    if (opts.color) {
        svg.setAttribute('stroke', opts.color);
    }

    svg.style.display = 'inline-block';
    svg.style.verticalAlign = 'middle';
    svg.style.flexShrink = '0';

    if (opts.className) {
        opts.className.split(' ').filter(Boolean).forEach((cls) => svg.classList.add(cls));
    }

    return svg;
}

export function getIcon(name: IconName, options?: number | IconOptions): string {
    return createIconElement(name, options).outerHTML;
}

export function getStatusIconBox(
    config: Pick<StatusConfig, 'icon' | 'color'>,
    options?: number | StatusBoxOptions
): string;
export function getStatusIconBox(
    config: Pick<StatusConfig, 'icon' | 'color'>,
    boxSize: number,
    iconSize: number
): string;
export function getStatusIconBox(
    icon: IconName,
    color: string,
    options?: number | StatusBoxOptions
): string;
export function getStatusIconBox(
    configOrIcon: Pick<StatusConfig, 'icon' | 'color'> | IconName,
    optionsOrColor?: number | StatusBoxOptions | string,
    thirdArg?: number | StatusBoxOptions
): string {
    let icon: IconName;
    let color: string;
    let boxOpts: Required<StatusBoxOptions>;

    if (typeof configOrIcon === 'string') {
        icon = configOrIcon;
        color = typeof optionsOrColor === 'string' ? optionsOrColor : '#666666';
        boxOpts = normalizeBoxOptions(thirdArg);
    } else {
        icon = configOrIcon.icon;
        color = configOrIcon.color;
        if (typeof optionsOrColor === 'number' && typeof thirdArg === 'number') {
            boxOpts = { boxSize: optionsOrColor, iconSize: thirdArg };
        } else {
            boxOpts = normalizeBoxOptions(optionsOrColor as number | StatusBoxOptions | undefined);
        }
    }

    const { boxSize, iconSize } = boxOpts;
    const readableColor = getReadableColor(color);

    const box = document.createElement('span');
    box.style.display = 'inline-flex';
    box.style.alignItems = 'center';
    box.style.justifyContent = 'center';
    box.style.width = `${boxSize}px`;
    box.style.height = `${boxSize}px`;
    box.style.borderRadius = '6px';
    box.style.backgroundColor = hexToRgba(color, 0.16);
    box.style.borderWidth = '1px';
    box.style.borderStyle = 'solid';
    box.style.borderColor = hexToRgba(color, 0.35);
    box.style.color = readableColor;
    box.style.flexShrink = '0';

    const svg = createIconElement(icon, { size: iconSize, color: readableColor });
    box.appendChild(svg);

    return box.outerHTML;
}

export function getStatusBadge(
    config: Pick<StatusConfig, 'icon' | 'color' | 'label'>,
    options?: StatusBadgeOptions
): string {
    const iconSize = options?.iconSize ?? 14;
    const fontSize = options?.fontSize ?? 12;
    const readableColor = getReadableColor(config.color);

    const badge = document.createElement('span');
    badge.style.display = 'inline-flex';
    badge.style.alignItems = 'center';
    badge.style.gap = '6px';
    badge.style.padding = '3px 10px';
    badge.style.borderRadius = '6px';
    badge.style.backgroundColor = hexToRgba(config.color, 0.16);
    badge.style.borderWidth = '1px';
    badge.style.borderStyle = 'solid';
    badge.style.borderColor = hexToRgba(config.color, 0.4);
    badge.style.color = readableColor;
    badge.style.fontSize = `${fontSize}px`;
    badge.style.fontWeight = '600';
    badge.style.lineHeight = '1.2';
    badge.style.whiteSpace = 'nowrap';

    const svg = createIconElement(config.icon, { size: iconSize, color: readableColor });
    const text = document.createElement('span');
    text.textContent = config.label;

    badge.appendChild(svg);
    badge.appendChild(text);

    return badge.outerHTML;
}

export function injectDataIcons(root: ParentNode = document): void {
    const placeholders = root.querySelectorAll<HTMLElement>('[data-icon]');
    placeholders.forEach((el) => {
        const iconName = el.dataset.icon as IconName | undefined;
        if (!iconName || !(iconName in ICONS)) return;

        const size = el.dataset.iconSize ? Number(el.dataset.iconSize) : 14;
        const className = el.dataset.iconClass || '';

        el.innerHTML = getIcon(iconName, { size, className });
    });
}
