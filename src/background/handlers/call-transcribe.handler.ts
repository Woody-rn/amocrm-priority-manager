export interface TranscribeCallMessage {
    action: 'transcribeCallRecord';
    recordUrl: string;
}

const CALL_TRANSCRIBE_PROMPT = `Прослушай запись телефонного разговора менеджера и клиента.
Сформируй короткий, аккуратный итог на русском языке для вставки в примечание amoCRM. 
Только напиши саму суть общения, например Иван - и тут суть разговора от лица кто отвечал на звонок`;

let lastUsedGoogleTabId: number | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

async function waitTabLoaded(tabId: number, timeoutMs = 15_000): Promise<void> {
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

export async function handleTranscribeCallRecord(
    recordUrl: string
): Promise<{ success: boolean; text?: string; error?: string }> {
    const audioRes = await fetch(recordUrl, { method: 'GET' });
    if (!audioRes.ok) {
        return { success: false, error: `Не удалось скачать запись (HTTP ${audioRes.status}).` };
    }

    const contentType = audioRes.headers.get('content-type') || 'audio/mpeg';
    if (contentType.includes('text/html')) {
        return {
            success: false,
            error: 'Sipuni вернул страницу входа вместо аудио. Авторизуйтесь на sipuni.com и повторите.'
        };
    }

    const buffer = await audioRes.arrayBuffer();
    if (buffer.byteLength === 0) {
        return { success: false, error: 'Файл записи пустой.' };
    }

    const base64 = arrayBufferToBase64(buffer);

    const withWww = 'https://' + 'www.' + 'google.com' + '/*';
    const withoutWww = 'https://' + 'google.com' + '/*';
    const tabs = await chrome.tabs.query({ url: [withWww, withoutWww] });
    const targetTab = tabs.find((t) => typeof t.id === 'number');
    if (!targetTab || targetTab.id === undefined) {
        return {
            success: false,
            error: 'Откройте вкладку поиска Google с активным AI Mode и повторите.'
        };
    }

    await chrome.tabs.update(targetTab.id, { autoDiscardable: false }).catch(() => {});

    if (
        lastUsedGoogleTabId === targetTab.id ||
        targetTab.discarded ||
        targetTab.status !== 'complete'
    ) {
        await chrome.tabs.reload(targetTab.id);
        await waitTabLoaded(targetTab.id);
    }
    lastUsedGoogleTabId = targetTab.id;

    const callIdMatch = recordUrl.match(/[?&]id=([^&]+)/);
    const safeId = callIdMatch
        ? callIdMatch[1].replace(/[^a-zA-Z0-9._-]/g, '_')
        : String(Date.now());
    const filename = `amo_call_${safeId}.mp3`;

    const payload = {
        action: 'googleTranscribeAudio',
        base64,
        mimeType: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
        filename,
        prompt: CALL_TRANSCRIBE_PROMPT
    };

    try {
        const res = (await chrome.tabs.sendMessage(targetTab.id, payload)) as
            | { success: boolean; text?: string; error?: string }
            | undefined;

        return res || { success: false, error: 'Вкладка Google не ответила. Обновите её (F5).' };
    } catch {
        await chrome.tabs.reload(targetTab.id);
        await waitTabLoaded(targetTab.id);
        try {
            const retryRes = (await chrome.tabs.sendMessage(targetTab.id, payload)) as
                | { success: boolean; text?: string; error?: string }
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
