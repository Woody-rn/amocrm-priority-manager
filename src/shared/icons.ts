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
import { getAccessibleAccentColor, hexToRgba } from './utils/color-math';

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
  isDarkTheme?: boolean;
}

export interface StatusBadgeOptions {
  iconSize?: number;
  fontSize?: number;
  isDarkTheme?: boolean;
}

const iconHtmlCache = new Map<string, string>();
const statusBoxHtmlCache = new Map<string, string>();
const statusBadgeHtmlCache = new Map<string, string>();

function normalizeIconOptions(options?: number | IconOptions): IconOptions {
  if (typeof options === 'number') {
    return { size: options };
  }
  return options ?? {};
}

function detectDarkTheme(): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  return document.body.classList.contains('theme-dark');
}

function normalizeBoxOptions(options?: number | StatusBoxOptions): Required<StatusBoxOptions> {
  if (typeof options === 'number') {
    return {
      boxSize: options,
      iconSize: Math.max(12, Math.round(options * 0.6)),
      isDarkTheme: detectDarkTheme()
    };
  }
  return {
    boxSize: options?.boxSize ?? 22,
    iconSize: options?.iconSize ?? 13,
    isDarkTheme: options?.isDarkTheme ?? detectDarkTheme()
  };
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
  const opts = normalizeIconOptions(options);
  const cacheKey = `${name}|${opts.size ?? 14}|${opts.strokeWidth ?? ''}|${opts.color ?? ''}|${opts.className ?? ''}`;
  const cached = iconHtmlCache.get(cacheKey);
  if (cached) return cached;

  const html = createIconElement(name, opts).outerHTML;
  iconHtmlCache.set(cacheKey, html);
  return html;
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
      boxOpts = {
        boxSize: optionsOrColor,
        iconSize: thirdArg,
        isDarkTheme: detectDarkTheme()
      };
    } else {
      boxOpts = normalizeBoxOptions(optionsOrColor as number | StatusBoxOptions | undefined);
    }
  }

  const { boxSize, iconSize, isDarkTheme } = boxOpts;
  const cacheKey = `${icon}|${color}|${boxSize}|${iconSize}|${isDarkTheme ? 1 : 0}`;
  const cached = statusBoxHtmlCache.get(cacheKey);
  if (cached) return cached;

  const readableColor = getAccessibleAccentColor(color, isDarkTheme, 4.5);

  const box = document.createElement('span');
  box.style.display = 'inline-flex';
  box.style.alignItems = 'center';
  box.style.justifyContent = 'center';
  box.style.width = `${boxSize}px`;
  box.style.height = `${boxSize}px`;
  box.style.borderRadius = '6px';
  box.style.backgroundColor = hexToRgba(color, isDarkTheme ? 0.22 : 0.16);
  box.style.borderWidth = '1px';
  box.style.borderStyle = 'solid';
  box.style.borderColor = hexToRgba(color, 0.4);
  box.style.color = readableColor;
  box.style.flexShrink = '0';

  const svg = createIconElement(icon, { size: iconSize, color: readableColor });
  box.appendChild(svg);

  const html = box.outerHTML;
  statusBoxHtmlCache.set(cacheKey, html);
  return html;
}

export function getStatusBadge(
    config: Pick<StatusConfig, 'icon' | 'color' | 'label'>,
    options?: StatusBadgeOptions
): string {
  const iconSize = options?.iconSize ?? 14;
  const fontSize = options?.fontSize ?? 12;
  const isDarkTheme = options?.isDarkTheme ?? detectDarkTheme();

  const cacheKey = `${config.icon}|${config.color}|${config.label}|${iconSize}|${fontSize}|${isDarkTheme ? 1 : 0}`;
  const cached = statusBadgeHtmlCache.get(cacheKey);
  if (cached) return cached;

  const readableColor = getAccessibleAccentColor(config.color, isDarkTheme, 4.5);

  const badge = document.createElement('span');
  badge.style.display = 'inline-flex';
  badge.style.alignItems = 'center';
  badge.style.gap = '6px';
  badge.style.padding = '3px 10px';
  badge.style.borderRadius = '6px';
  badge.style.backgroundColor = hexToRgba(config.color, isDarkTheme ? 0.22 : 0.16);
  badge.style.borderWidth = '1px';
  badge.style.borderStyle = 'solid';
  badge.style.borderColor = hexToRgba(config.color, 0.42);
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

  const html = badge.outerHTML;
  statusBadgeHtmlCache.set(cacheKey, html);
  return html;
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
