import type { Client } from '../../shared/types';
import { StorageService } from '../../shared/storage';
import { KodeksStorageService } from '../../shared/kodeks-storage.service';
import { DiagnosticsService } from '../../shared/diagnostics';
import { showOptionsToast } from './toast';

export interface SystemToolsCallbacks {
    onDataChanged: () => Promise<void>;
    onKodeksChanged: () => Promise<void>;
}

export class SystemToolsController {
    private storage = new StorageService();
    private kodeksStorage = new KodeksStorageService();

    constructor(
        private diag: DiagnosticsService,
        private callbacks: SystemToolsCallbacks
    ) {}

    setup(): void {
        document.getElementById('exportBtn')?.addEventListener('click', () => void this.handleExport());
        document.getElementById('importBtn')?.addEventListener('click', () => {
            document.getElementById('importFile')?.click();
        });
        document.getElementById('importFile')?.addEventListener('change', (e) => void this.handleImport(e));
        document.getElementById('clearAllBtn')?.addEventListener('click', () => void this.handleClearAll());
        document.getElementById('clearAiDataBtn')?.addEventListener('click', () => void this.handleClearAiData());
        document.getElementById('downloadDiagLogBtn')?.addEventListener('click', () => {
            void this.downloadDiagLog();
        });
        document.getElementById('clearDiagLogBtn')?.addEventListener('click', () => {
            void this.clearDiagLog();
        });

        document.getElementById('deleteInactiveBtn')?.addEventListener('click', async () => {
            const clients = await this.storage.getAllClients();
            const inactiveCount = clients.filter((c) => c.isInactive).length;
            if (inactiveCount === 0) {
                showOptionsToast('Неактивных сделок в базе нет');
                return;
            }
            if (!confirm(`Удалить ${inactiveCount} неактивных сделок из базы?\n\nЭто действие нельзя отменить.`)) {
                return;
            }
            const deleted = await this.storage.deleteInactiveClients();
            await this.callbacks.onDataChanged();
            await this.updateStats();
            showOptionsToast(`Удалено неактивных сделок: ${deleted}`);
        });

        document.getElementById('cleanupKodeksBtn')?.addEventListener('click', async () => {
            const clients = await this.storage.getAllClients();
            const removed = await this.kodeksStorage.cleanupStaleInns(clients);
            if (removed === 0) {
                showOptionsToast('Все сохранённые ИНН относятся к активным сделкам');
                return;
            }
            await this.callbacks.onKodeksChanged();
            await this.updateStats();
            showOptionsToast(`Очищено устаревших записей Кодекса: ${removed}`);
        });
    }

    async updateStats(): Promise<void> {
        const summaryEl = document.getElementById('dbStatsSummary');
        if (!summaryEl) return;

        const [clients, registry, bytes] = await Promise.all([
            this.storage.getAllClients(),
            this.kodeksStorage.getRegistry(),
            this.storage.getStorageUsageBytes()
        ]);

        const inactiveCount = clients.filter((c) => c.isInactive).length;
        const activeCount = clients.length - inactiveCount;
        const kodeksCount = Object.keys(registry).length;
        const usedKb = (bytes / 1024).toFixed(1);

        summaryEl.innerHTML = `
            Всего сделок в базе: <strong>${clients.length}</strong> (активных: <strong>${activeCount}</strong>, неактивных: <strong>${inactiveCount}</strong>) ·
            Проверено ИНН в Кодексе: <strong>${kodeksCount}</strong> ·
            Занято памяти: <strong>${usedKb} КБ</strong> из 10 240 КБ
        `;
    }

    private async handleExport(): Promise<void> {
        const clients = await this.storage.getAllClients();
        if (clients.length === 0) {
            showOptionsToast('Нет данных для экспорта');
            return;
        }
        const json = JSON.stringify(clients, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `amo-clients-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 100);
    }

    private async handleImport(e: Event): Promise<void> {
        const input = e.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        try {
            const text = await file.text();
            const imported = JSON.parse(text) as Client[];
            if (!Array.isArray(imported)) {
                alert('Неверный формат файла');
                return;
            }
            await this.storage.saveAllClients(imported);
            await this.callbacks.onDataChanged();
            await this.updateStats();
            showOptionsToast(`Импортировано: ${imported.length} клиентов`);
        } catch (error) {
            this.diag.error('Import failed', error);
            alert('Ошибка импорта');
        } finally {
            input.value = '';
        }
    }

    private async handleClearAll(): Promise<void> {
        const clients = await this.storage.getAllClients();
        if (clients.length === 0) {
            showOptionsToast('Хранилище уже пусто');
            return;
        }
        if (
            !confirm(
                `Удалить всех клиентов?\n\nБудет удалено: ${clients.length} записей\n\nЭто действие нельзя отменить!`
            )
        ) {
            return;
        }
        await this.storage.clearAll();
        await this.callbacks.onDataChanged();
        await this.updateStats();
        showOptionsToast(`Удалено: ${clients.length} клиентов`);
    }

    private async handleClearAiData(): Promise<void> {
        const clients = await this.storage.getAllClients();
        const hasAiData = clients.some((c) => c.aiRecommendedStatus || c.aiScore || c.description);
        if (!hasAiData) {
            showOptionsToast('В базе нет данных ИИ-анализа');
            return;
        }
        if (
            !confirm(
                'Сбросить весь ИИ-анализ (оценки, рекомендации, описания) у всех сделок?\n\nЭто действие нельзя отменить.'
            )
        ) {
            return;
        }
        const clearedCount = await this.storage.clearAiData();
        await this.callbacks.onDataChanged();
        showOptionsToast(`ИИ-данные очищены у ${clearedCount} сделок`);
    }

    private async downloadDiagLog(): Promise<void> {
        const log = await DiagnosticsService.getLog();
        if (log.length === 0) {
            showOptionsToast('Лог пуст');
            return;
        }
        const text = log
            .map(
                (entry) =>
                    `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}` +
                    (entry.data ? `\n  DATA: ${JSON.stringify(entry.data, null, 2)}` : '')
            )
            .join('\n');
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `amo-priority-manager-log-${new Date().toISOString().split('T')[0]}.txt`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 100);
    }

    private async clearDiagLog(): Promise<void> {
        if (!confirm('Очистить диагностический лог?')) return;
        await DiagnosticsService.clearLog();
        showOptionsToast('Лог очищен');
    }
}
