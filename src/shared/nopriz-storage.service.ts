import type { NoprizCheckResult, NoprizRegistryMap } from './types';
import { STORAGE_KEYS } from './constants';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class NoprizStorageService {
    private storage = chrome.storage.local;

    async getRegistry(): Promise<NoprizRegistryMap> {
        const res = await this.storage.get(STORAGE_KEYS.noprizRegistry);
        return (res[STORAGE_KEYS.noprizRegistry] as NoprizRegistryMap) || {};
    }

    async getByInn(inn: string | null | undefined): Promise<NoprizCheckResult | null> {
        if (!inn) return null;
        const clean = inn.trim();
        if (!clean) return null;
        const registry = await this.getRegistry();
        return registry[clean] || null;
    }

    isFresh(record: NoprizCheckResult | null | undefined): boolean {
        if (!record?.checkedAt) return false;
        const checkedMs = new Date(record.checkedAt).getTime();
        return !Number.isNaN(checkedMs) && Date.now() - checkedMs < CACHE_TTL_MS;
    }

    async saveResult(result: NoprizCheckResult): Promise<void> {
        const registry = await this.getRegistry();
        registry[result.inn] = result;
        await this.storage.set({ [STORAGE_KEYS.noprizRegistry]: registry });
    }
}
