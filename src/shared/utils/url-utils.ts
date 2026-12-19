export function normalizeBaseUrl(baseUrl: string | null | undefined): string {
    return (baseUrl || '').trim().replace(/\/+$/, '');
}

export function buildAmoEntityUrl(baseUrl: string | null | undefined, path: string): string {
    if (path.startsWith('http')) return path;
    const cleanBase = normalizeBaseUrl(baseUrl);
    const cleanPath = path.replace(/^\/+/, '');
    return cleanBase ? `${cleanBase}/${cleanPath}` : `/${cleanPath}`;
}
