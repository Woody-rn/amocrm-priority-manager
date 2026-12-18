import type { Client } from '../../shared/types';
import { StorageService } from '../../shared/storage';
import { YandexDiskStorage } from '../../shared/cloud/YandexDiskStorage';
import { DiagnosticsService } from '../../shared/diagnostics';
import { getIcon } from '../../shared/icons';
import { showOptionsToast } from './toast';

export interface CloudSectionCallbacks {
    onDataRestored: () => Promise<void>;
}

export async function setupCloudSection(
    diag: DiagnosticsService,
    callbacks: CloudSectionCallbacks
): Promise<void> {
    const storage = new StorageService();
    const cloudStorage = new YandexDiskStorage();

    const connectBtn = document.getElementById('cloudConnectBtn') as HTMLButtonElement | null;
    const uploadBtn = document.getElementById('cloudUploadBtn') as HTMLButtonElement | null;
    const openCloudBtn = document.getElementById('cloudOpenBtn') as HTMLAnchorElement | null;
    if (openCloudBtn) {
        openCloudBtn.href = cloudStorage.getBackupFolderUrl();
    }

    const disconnectBtn = document.getElementById('cloudDisconnectBtn') as HTMLButtonElement | null;
    const statusEl = document.getElementById('cloudStatus');
    const backupsEl = document.getElementById('cloudBackups');
    if (!connectBtn || !uploadBtn || !statusEl || !backupsEl) return;

    const restoreBackup = async (path: string): Promise<void> => {
        if (!confirm('Восстановить базу из этого бэкапа? Текущие данные будут перезаписаны!')) return;
        try {
            const data = await cloudStorage.download(path);
            if (!data) {
                alert('Не удалось скачать бэкап (пустой файл)');
                return;
            }
            const imported = JSON.parse(data) as Client[];
            if (!Array.isArray(imported)) {
                alert('Неверный формат файла бэкапа');
                return;
            }
            await storage.saveAllClients(imported);
            await callbacks.onDataRestored();
            showOptionsToast(`База восстановлена! Записей: ${imported.length}`);
        } catch (e) {
            diag.error('Cloud restore failed', e);
            alert('Ошибка восстановления: ' + (e as Error).message);
        }
    };

    const renderBackups = async (): Promise<void> => {
        try {
            backupsEl.innerHTML = `<div class="cloud-loading">${getIcon('loading', 14)} Загрузка списка...</div>`;
            const files = await cloudStorage.listBackups();
            if (files.length === 0) {
                backupsEl.innerHTML =
                    'Бэкапов пока нет. Нажмите «Сохранить в облако», чтобы создать первый.';
                return;
            }
            backupsEl.innerHTML = files
                .map(
                    (f) => `<div class="cloud-backup-item">
                        <span class="cloud-backup-name">${f.name}</span>
                        <span class="cloud-backup-date">${new Date(f.modified).toLocaleString('ru-RU')}</span>
                        <button data-path="${f.path}" class="btn-small restore-btn">${getIcon('download', 13)} Восстановить</button>
                        <button data-path="${f.path}" class="btn-small delete-btn" title="Удалить бэкап">${getIcon('trash', 13)}</button>
                    </div>`
                )
                .join('');

            backupsEl.querySelectorAll('.restore-btn').forEach((btn) => {
                btn.addEventListener('click', async (e) => {
                    const target = (e.target as HTMLElement).closest('button');
                    const path = target?.dataset.path;
                    if (path) await restoreBackup(path);
                });
            });

            backupsEl.querySelectorAll('.delete-btn').forEach((btn) => {
                btn.addEventListener('click', async (e) => {
                    const target = (e.target as HTMLElement).closest('button');
                    const path = target?.dataset.path;
                    if (path && confirm('Удалить этот бэкап?')) {
                        try {
                            await cloudStorage.delete(path);
                            await renderBackups();
                        } catch (err) {
                            alert('Ошибка удаления: ' + (err as Error).message);
                        }
                    }
                });
            });
        } catch (e) {
            diag.error('Cloud render backups failed', e);
            backupsEl.innerHTML = `<div class="cloud-error">${getIcon('warning', 14)} Ошибка загрузки списка бэкапов. Проверьте подключение.</div>`;
        }
    };

    const updateUI = async (): Promise<void> => {
        const connected = await cloudStorage.isConnected();
        if (connected) {
            statusEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${getIcon('checkCircle', 15)} Подключено</span>`;
            statusEl.style.color = 'var(--success-color, #4caf50)';
            uploadBtn.disabled = false;
            connectBtn.classList.add('is-hidden');
            if (openCloudBtn) openCloudBtn.classList.remove('is-hidden');
            if (disconnectBtn) disconnectBtn.classList.remove('is-hidden');
        } else {
            statusEl.textContent = '⚪ Не подключено';
            statusEl.style.color = 'var(--text-muted, #666)';
            uploadBtn.disabled = true;
            connectBtn.classList.remove('is-hidden');
            if (openCloudBtn) openCloudBtn.classList.add('is-hidden');
            if (disconnectBtn) disconnectBtn.classList.add('is-hidden');
            backupsEl.innerHTML = 'Подключитесь к Яндекс.Диску, чтобы увидеть бэкапы.';
            return;
        }
        await renderBackups();
    };

    connectBtn.addEventListener('click', async () => {
        try {
            statusEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${getIcon('loading', 14)} Подключение...</span>`;
            await cloudStorage.connect();
            await updateUI();
        } catch (e) {
            diag.error('Cloud connect failed', e);
            statusEl.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;">${getIcon('warning', 14)} Ошибка авторизации</span>`;
            statusEl.style.color = 'var(--danger-color, #f44336)';
            backupsEl.innerHTML = `<div class="cloud-error">${getIcon('warning', 14)} Не удалось авторизоваться. Проверьте настройки приложения в Яндекс OAuth.</div>`;
        }
    });

    if (disconnectBtn) {
        disconnectBtn.addEventListener('click', async () => {
            if (!confirm('Отключить синхронизацию с Яндекс.Диском?')) return;
            await cloudStorage.disconnect();
            await updateUI();
        });
    }

    uploadBtn.addEventListener('click', async () => {
        try {
            uploadBtn.disabled = true;
            uploadBtn.innerHTML = `${getIcon('loading', 14)} Сохранение...`;
            const clients = await storage.getAllClients();
            const json = JSON.stringify(clients, null, 2);
            const now = new Date();
            const datePart = now.toISOString().split('T')[0];
            const timePart = now.toTimeString().split(' ')[0].replace(/:/g, '-');
            const filename = `amo-clients-${datePart}_${timePart}.json`;
            await cloudStorage.upload(json, filename);
            await renderBackups();
        } catch (e) {
            diag.error('Cloud upload failed', e);
            alert('Ошибка сохранения: ' + (e as Error).message);
        } finally {
            uploadBtn.disabled = false;
            uploadBtn.innerHTML = `${getIcon('save', 14)} Сохранить в облако`;
        }
    });

    await updateUI();
}