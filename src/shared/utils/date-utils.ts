export function parseEndOfDayTimestamp(rawDate: string | null | undefined): number | null {
    if (!rawDate) return null;
    const clean = rawDate.trim();
    if (!clean) return null;

    const ruMatch = clean.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
    if (ruMatch) {
        const [, dd, mm, yyyy] = ruMatch;
        const ms = new Date(`${yyyy}-${mm}-${dd}T23:59:59`).getTime();
        return Number.isNaN(ms) ? null : ms;
    }

    const ms = new Date(clean).getTime();
    return Number.isNaN(ms) ? null : ms;
}

export function getStartOfTodayTimestamp(now: Date = new Date()): number {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export function getDaysUntilDate(rawDate: string | null | undefined): number | null {
    const targetMs = parseEndOfDayTimestamp(rawDate);
    if (targetMs === null) return null;
    return Math.floor((targetMs - getStartOfTodayTimestamp()) / (24 * 60 * 60 * 1000));
}

export function isDateExpired(rawDate: string | null | undefined): boolean {
    const targetMs = parseEndOfDayTimestamp(rawDate);
    if (targetMs === null) return false;
    return Date.now() > targetMs;
}
