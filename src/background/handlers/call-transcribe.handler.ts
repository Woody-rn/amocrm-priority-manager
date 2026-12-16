export interface TranscribeCallMessage {
    action: 'transcribeCallRecord';
    recordUrl: string;
}

const CALL_TRANSCRIBE_PROMPT = `Прослушай запись телефонного разговора менеджера и клиента.
Сформируй короткий, аккуратный итог на русском языке для вставки в примечание amoCRM. 
Только напиши саму суть общения, например Иван - и тут суть разговора от лица кто отвечал на звонок`;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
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
            error: 'Откройте вкладку https://google.com с активным AI Mode и повторите.'
        };
    }

    const callIdMatch = recordUrl.match(/[?&]id=([^&]+)/);
    const safeId = callIdMatch
        ? callIdMatch[1].replace(/[^a-zA-Z0-9._-]/g, '_')
        : String(Date.now());
    const filename = `amo_call_${safeId}.mp3`;

    try {
        const res = (await chrome.tabs.sendMessage(targetTab.id, {
            action: 'googleTranscribeAudio',
            base64,
            mimeType: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
            filename,
            prompt: CALL_TRANSCRIBE_PROMPT
        })) as { success: boolean; text?: string; error?: string } | undefined;

        return res || { success: false, error: 'Вкладка Google не ответила. Обновите её (F5).' };
    } catch {
        return {
            success: false,
            error: 'Не удалось связаться со вкладкой Google. Обновите вкладку поиска (F5).'
        };
    }
}
