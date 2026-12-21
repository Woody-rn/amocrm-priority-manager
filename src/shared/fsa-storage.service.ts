import type { FsaCheckResult, FsaRegistryMap } from './types';
import { STORAGE_KEYS } from './constants';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export class FsaStorageService {
    private storage = chrome.storage.local;

    async getRegistry(): Promise<FsaRegistryMap> {
        const res = await this.storage.get(STORAGE_KEYS.fsaRegistry);
        return (res[STORAGE_KEYS.fsaRegistry] as FsaRegistryMap) || {};
    }

    async getByInn(inn: string | null | undefined): Promise<FsaCheckResult | null> {
        if (!inn) return null;
        const clean = inn.trim();
        if (!clean) return null;
        const registry = await this.getRegistry();
        return registry[clean] || null;
    }

    isFresh(record: FsaCheckResult | null | undefined): boolean {
        if (!record?.checkedAt) return false;
        const checkedMs = new Date(record.checkedAt).getTime();
        return !Number.isNaN(checkedMs) && Date.now() - checkedMs < CACHE_TTL_MS;
    }

    async saveResult(result: FsaCheckResult): Promise<void> {
        const registry = await this.getRegistry();
        registry[result.inn] = result;
        await this.storage.set({ [STORAGE_KEYS.fsaRegistry]: registry });
    }
}
