export interface GoogleTabTextResult {
    success: boolean;
    text?: string;
    error?: string;
}

export class GoogleAiTabService {
    private async waitTabLoaded(tabId: number, timeoutMs = 15_000): Promise<void> {
        const tab = await chrome.tabs.get(tabId);
        if (tab.status === 'complete' && !tab.discarded) {
            await new Promise((r) => setTimeout(r, 400));
            return;
        }

        await new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
                chrome.tabs.onUpdated.removeListener(listener);
                resolve();
            }, timeoutMs);

            const listener = (updatedId: number, info: chrome.tabs.TabChangeInfo) => {
                if (updatedId === tabId && info.status === 'complete') {
                    clearTimeout(timer);
                    chrome.tabs.onUpdated.removeListener(listener);
                    resolve();
                }
            };

            chrome.tabs.onUpdated.addListener(listener);
        });

        await new Promise((r) => setTimeout(r, 600));
    }

    private async isTabResponsive(tabId: number, timeoutMs = 1500): Promise<boolean> {
        try {
            const res = await Promise.race([
                chrome.tabs.sendMessage(tabId, { action: 'googlePing' }) as Promise<{ alive?: boolean }>,
                new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
            ]);
            return Boolean(res?.alive);
        } catch {
            return false;
        }
    }

    async prepareTab(): Promise<{ tabId?: number; error?: string }> {
        const withWww = 'https://' + 'www.' + 'google.com' + '/*';
        const withoutWww = 'https://' + 'google.com' + '/*';
        const tabs = await chrome.tabs.query({ url: [withWww, withoutWww] });
        const targetTab = tabs.find((t) => typeof t.id === 'number');

        if (!targetTab || targetTab.id === undefined) {
            return {
                error: 'Откройте вкладку поиска Google с активным AI Mode и повторите.'
            };
        }

        await chrome.tabs.update(targetTab.id, { autoDiscardable: false }).catch(() => {});

        const sessionData = await chrome.storage.session.get('lastUsedGoogleTabId');
        const wasUsedBefore = sessionData.lastUsedGoogleTabId === targetTab.id;
        const responsive =
            !targetTab.discarded &&
            targetTab.status === 'complete' &&
            (await this.isTabResponsive(targetTab.id));

        if (wasUsedBefore || !responsive) {
            await chrome.tabs.reload(targetTab.id);
            await this.waitTabLoaded(targetTab.id);
        }
        await chrome.storage.session.set({ lastUsedGoogleTabId: targetTab.id });

        return { tabId: targetTab.id };
    }

    async sendToTab(payload: Record<string, unknown>): Promise<GoogleTabTextResult> {
        const prepared = await this.prepareTab();
        if (!prepared.tabId) {
            return { success: false, error: prepared.error };
        }

        try {
            const res = (await chrome.tabs.sendMessage(prepared.tabId, payload)) as
                | GoogleTabTextResult
                | undefined;
            return res || { success: false, error: 'Вкладка Google не ответила. Обновите её (F5).' };
        } catch {
            await chrome.tabs.reload(prepared.tabId);
            await this.waitTabLoaded(prepared.tabId);
            try {
                const retryRes = (await chrome.tabs.sendMessage(prepared.tabId, payload)) as
                    | GoogleTabTextResult
                    | undefined;
                return retryRes || { success: false, error: 'Вкладка Google не ответила.' };
            } catch {
                return {
                    success: false,
                    error: 'Не удалось связаться со вкладкой Google. Обновите вкладку поиска (F5).'
                };
            }
        }
    }

    async askText(prompt: string): Promise<{ success: boolean; content?: string; error?: string }> {
        const res = await this.sendToTab({
            action: 'googleAskText',
            prompt
        });

        if (res.success && res.text) {
            return { success: true, content: res.text };
        }
        return { success: false, error: res.error || 'Google AI не вернул текстовый ответ.' };
    }
}
