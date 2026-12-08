import type { Client, KodeksCheckResult, KodeksRegistryMap } from './types';
import { STORAGE_KEYS } from './constants';

export class KodeksStorageService {
    private storage = chrome.storage.local;
    static readonly RADAR_HORIZON_DAYS = 7;

    /**
     * Возвращает количество целых дней до даты till (0 = сегодня, < 0 = просрочена, null = нет даты).
     */
    getDaysUntilTill(till: string | null | undefined): number | null {
        if (!till) return null;
        const clean = till.trim();

        let targetMs = NaN;
        const ruMatch = clean.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
        if (ruMatch) {
            const [, dd, mm, yyyy] = ruMatch;
            targetMs = new Date(`${yyyy}-${mm}-${dd}T23:59:59`).getTime();
        } else {
            targetMs = new Date(clean).getTime();
        }

        if (Number.isNaN(targetMs)) return null;

        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const diffDays = Math.floor((targetMs - startOfToday) / (24 * 60 * 60 * 1000));
        return diffDays;
    }

    /**
     * Сводка для Радара освобождений и продлений (в пределах RADAR_HORIZON_DAYS дней).
     */
    getRadarSummary(
        clients: Client[],
        registry: KodeksRegistryMap,
        horizonDays: number = KodeksStorageService.RADAR_HORIZON_DAYS
    ): { soonFreeCount: number; ourExpiringCount: number } {
        const activeInns = new Set<string>();
        for (const c of clients) {
            if (c.isInactive) continue;
            const inn = c.originalCompanyINN?.trim();
            if (inn && /^\d{10,12}$/.test(inn)) {
                activeInns.add(inn);
            }
        }

        let soonFreeCount = 0;
        let ourExpiringCount = 0;

        for (const inn of activeInns) {
            const rec = registry[inn];
            if (!rec?.till) continue;

            const days = this.getDaysUntilTill(rec.till);
            if (days === null || days < 0 || days > horizonDays) continue;

            if (rec.state === 'stop_list' || rec.state === 'assigned_other') {
                soonFreeCount++;
            } else if (rec.state === 'assigned_us') {
                ourExpiringCount++;
            }
        }

        return { soonFreeCount, ourExpiringCount };
    }

    async getRegistry(): Promise<KodeksRegistryMap> {
        const res = await this.storage.get(STORAGE_KEYS.kodeksRegistry);
        return (res[STORAGE_KEYS.kodeksRegistry] as KodeksRegistryMap) || {};
    }

    async getByInn(inn: string | null | undefined): Promise<KodeksCheckResult | null> {
        if (!inn) return null;
        const cleanInn = inn.trim();
        if (!cleanInn) return null;
        const registry = await this.getRegistry();
        return registry[cleanInn] || null;
    }

    async saveResult(result: KodeksCheckResult): Promise<void> {
        const registry = await this.getRegistry();
        registry[result.inn] = result;
        await this.storage.set({ [STORAGE_KEYS.kodeksRegistry]: registry });
    }

    async saveBatch(results: KodeksCheckResult[]): Promise<void> {
        if (results.length === 0) return;
        const registry = await this.getRegistry();
        for (const item of results) {
            registry[item.inn] = item;
        }
        await this.storage.set({ [STORAGE_KEYS.kodeksRegistry]: registry });
    }

    /**
     * Проверяет, истекла ли дата закрепления till (поддерживает YYYY-MM-DD и DD.MM.YYYY).
     */
    isTillExpired(till: string | null): boolean {
        if (!till) return false;
        const clean = till.trim();

        let targetMs = NaN;
        const ruMatch = clean.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
        if (ruMatch) {
            const [, dd, mm, yyyy] = ruMatch;
            targetMs = new Date(`${yyyy}-${mm}-${dd}T23:59:59`).getTime();
        } else {
            targetMs = new Date(clean).getTime();
        }

        if (Number.isNaN(targetMs)) return false;
        return Date.now() > targetMs;
    }

    /**
     * Возвращает список уникальных ИНН для ежедневной автопроверки:
     * 1) все активные компании с ИНН (по любым воронкам);
     * 2) исключает ИНН с действующей (неистёкшей) датой till и уже проверенные сегодня.
     */
    collectInnsForDailySync(
        clients: Client[],
        registry: KodeksRegistryMap
    ): string[] {
        const eligibleInns = new Set<string>();

        for (const client of clients) {
            if (client.isInactive) continue;
            const inn = client.originalCompanyINN?.trim();
            if (!inn || !/^\d{10,12}$/.test(inn)) continue;
            eligibleInns.add(inn);
        }

        const now = new Date();
        const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

        const result: string[] = [];
        for (const inn of eligibleInns) {
            const existing = registry[inn];
            if (!existing) {
                result.push(inn);
                continue;
            }

            if (existing.state === 'assigned_us') continue;

            if (existing.till && !this.isTillExpired(existing.till)) {
                continue;
            }

            const checkedMs = new Date(existing.checkedAt).getTime();
            if (checkedMs >= startOfTodayMs) {
                continue;
            }

            result.push(inn);
        }

        return result;
    }

    async cleanupStaleInns(clients: Client[]): Promise<number> {
        const activeInns = new Set(
            clients
                .filter((c) => !c.isInactive && c.originalCompanyINN)
                .map((c) => c.originalCompanyINN!.trim())
        );

        const registry = await this.getRegistry();
        let removedCount = 0;

        for (const inn of Object.keys(registry)) {
            if (!activeInns.has(inn)) {
                delete registry[inn];
                removedCount++;
            }
        }

        if (removedCount > 0) {
            await this.storage.set({ [STORAGE_KEYS.kodeksRegistry]: registry });
        }
        return removedCount;
    }
}
