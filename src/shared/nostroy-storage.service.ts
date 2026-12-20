import type { NostroyCheckResult, NostroyRegistryMap } from './types';
import { STORAGE_KEYS } from './constants';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class NostroyStorageService {
    private storage = chrome.storage.local;

    async getRegistry(): Promise<NostroyRegistryMap> {
        const res = await this.storage.get(STORAGE_KEYS.nostroyRegistry);
        return (res[STORAGE_KEYS.nostroyRegistry] as NostroyRegistryMap) || {};
    }

    async getByInn(inn: string | null | undefined): Promise<NostroyCheckResult | null> {
        if (!inn) return null;
        const clean = inn.trim();
        if (!clean) return null;
        const registry = await this.getRegistry();
        return registry[clean] || null;
    }

    isFresh(record: NostroyCheckResult | null | undefined): boolean {
        if (!record?.checkedAt) return false;
        const checkedMs = new Date(record.checkedAt).getTime();
        return !Number.isNaN(checkedMs) && Date.now() - checkedMs < CACHE_TTL_MS;
    }

    async saveResult(result: NostroyCheckResult): Promise<void> {
        const registry = await this.getRegistry();
        registry[result.inn] = result;
        await this.storage.set({ [STORAGE_KEYS.nostroyRegistry]: registry });
    }
}
