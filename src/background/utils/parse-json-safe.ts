export async function parseJsonSafe<T>(res: Response, stepName: string): Promise<T> {
    const raw = await res.text();
    try {
        return JSON.parse(raw) as T;
    } catch {
        const snippet = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        throw new Error(`[${stepName}] Сервер вернул HTML вместо JSON (HTTP ${res.status}): ${snippet}`);
    }
}
