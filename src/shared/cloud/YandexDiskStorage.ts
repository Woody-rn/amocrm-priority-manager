import type { CloudFile, ICloudStorage } from './types';

const CLIENT_ID = '2a0b62c1ea5a4d1099d1be7d4d194c30';
const AUTH_URL = 'https://oauth.yandex.ru/authorize';
const API_URL = 'https://cloud-api.yandex.net/v1/disk';
const BACKUP_FOLDER = '/amo-backups';
const DISK_WEB_URL = 'https://disk.yandex.ru/client/disk';

export class YandexDiskStorage implements ICloudStorage {
    readonly id = 'yandex';
    readonly name = 'Яндекс.Диск';

    private tokenKey = 'yandexToken';
    private token: string | null = null;

    // Промис для предотвращения гонки при инициализации
    private initPromise: Promise<void>;

    constructor() {
        this.initPromise = this.loadToken();
    }

    private async loadToken(): Promise<void> {
        const result = await chrome.storage.local.get(this.tokenKey);
        this.token = result[this.tokenKey] || null;
    }

    private async saveToken(token: string): Promise<void> {
        this.token = token;
        await chrome.storage.local.set({ [this.tokenKey]: token });
    }

    async connect(): Promise<void> {
        const redirectUri = chrome.identity.getRedirectURL();
        const authUrl = `${AUTH_URL}?response_type=token&client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}`;

        return new Promise((resolve, reject) => {
            chrome.identity.launchWebAuthFlow(
                { url: authUrl, interactive: true },
                (responseUrl) => {
                    if (chrome.runtime.lastError || !responseUrl) {
                        reject(new Error(chrome.runtime.lastError?.message || 'Ошибка авторизации'));
                        return;
                    }

                    const urlParams = new URLSearchParams(responseUrl.split('#')[1]);
                    const accessToken = urlParams.get('access_token');

                    if (accessToken) {
                        this.saveToken(accessToken).then(resolve).catch(reject);
                    } else {
                        reject(new Error('Токен не получен'));
                    }
                }
            );
        });
    }

    async disconnect(): Promise<void> {
        this.token = null;
        await chrome.storage.local.remove(this.tokenKey);
    }

    async isConnected(): Promise<boolean> {
        // Ждем завершения инициализации (загрузки токена)
        await this.initPromise;
        return !!this.token;
    }

    private async ensureFolder(): Promise<void> {
        await this.initPromise;
        const response = await fetch(`${API_URL}/resources?path=${encodeURIComponent(BACKUP_FOLDER)}`, {
            headers: { Authorization: `OAuth ${this.token}` }
        });

        if (response.status === 404) {
            await fetch(`${API_URL}/resources?path=${encodeURIComponent(BACKUP_FOLDER)}`, {
                method: 'PUT',
                headers: { Authorization: `OAuth ${this.token}` }
            });
        }
    }

    async upload(data: string, filename: string): Promise<void> {
        await this.initPromise;
        if (!this.token) throw new Error('Нет авторизации');
        await this.ensureFolder();

        const fullPath = `${BACKUP_FOLDER}/${filename}`;

        const uploadUrlResponse = await fetch(
            `${API_URL}/resources/upload?path=${encodeURIComponent(fullPath)}&overwrite=true`,
            { headers: { Authorization: `OAuth ${this.token}` } }
        );

        if (!uploadUrlResponse.ok) {
            throw new Error('Не удалось получить URL для загрузки');
        }

        const { href } = await uploadUrlResponse.json();

        const uploadResponse = await fetch(href, {
            method: 'PUT',
            body: data
        });

        if (!uploadResponse.ok) {
            throw new Error('Не удалось загрузить файл');
        }
    }

    async listBackups(): Promise<CloudFile[]> {
        await this.initPromise;
        if (!this.token) throw new Error('Нет авторизации');
        await this.ensureFolder();

        const response = await fetch(
            `${API_URL}/resources?path=${encodeURIComponent(BACKUP_FOLDER)}&sort=-modified&limit=20`,
            { headers: { Authorization: `OAuth ${this.token}` } }
        );

        if (!response.ok) {
            if (response.status === 404) return [];
            throw new Error('Не удалось получить список файлов');
        }

        const data = await response.json();
        const items = data._embedded?.items || [];

        return items
            .filter((item: any) => item.name.endsWith('.json'))
            .map((item: any) => ({
                name: item.name,
                path: item.path,
                size: item.size,
                modified: item.modified
            }));
    }

    async download(path: string): Promise<string | null> {
        await this.initPromise;
        if (!this.token) throw new Error('Нет авторизации');

        const downloadUrlResponse = await fetch(
            `${API_URL}/resources/download?path=${encodeURIComponent(path)}`,
            { headers: { Authorization: `OAuth ${this.token}` } }
        );

        if (!downloadUrlResponse.ok) {
            throw new Error('Не удалось получить URL для скачивания');
        }

        const { href } = await downloadUrlResponse.json();

        const downloadResponse = await fetch(href);
        if (!downloadResponse.ok) {
            throw new Error('Не удалось скачать файл');
        }

        return await downloadResponse.text();
    }

    async delete(path: string): Promise<void> {
        await this.initPromise;
        if (!this.token) throw new Error('Нет авторизации');

        const response = await fetch(`${API_URL}/resources?path=${encodeURIComponent(path)}`, {
            method: 'DELETE',
            headers: { Authorization: `OAuth ${this.token}` }
        });

        if (!response.ok) {
            throw new Error('Не удалось удалить файл');
        }
    }

    getBackupFolderUrl(): string {
        const cleanPath = BACKUP_FOLDER.replace(/^\/+/, '');
        return `${DISK_WEB_URL}/${cleanPath}`;
    }
}