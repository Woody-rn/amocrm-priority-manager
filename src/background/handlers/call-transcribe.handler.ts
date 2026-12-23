import { GoogleAiTabService } from '../services/google-ai-tab.service';

export interface TranscribeCallMessage {
    action: 'transcribeCallRecord';
    recordUrl: string;
}

const CALL_TRANSCRIBE_PROMPT = `Прослушай запись телефонного разговора менеджера и клиента.
Сформируй короткий, аккуратный итог на русском языке для вставки в примечание amoCRM. 
Только напиши саму суть общения, например Иван - и тут суть разговора от лица кто отвечал на звонок.
Мне нужен только твой ответ. Напиши так, как будто ты сам звонил и пишешь результат.`;

const googleTabService = new GoogleAiTabService();

function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function pushResultToAmoTab(sourceTabId: number | undefined, recordUrl: string, text: string): void {
    if (typeof sourceTabId !== 'number') return;
    void chrome.tabs
        .sendMessage(sourceTabId, {
            action: 'transcribeResult',
            recordUrl,
            text
        })
        .catch(() => {});
}

export async function handleTranscribeCallRecord(
    recordUrl: string,
    sourceTabId?: number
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
    const callIdMatch = recordUrl.match(/[?&]id=([^&]+)/);
    const safeId = callIdMatch
        ? callIdMatch[1].replace(/[^a-zA-Z0-9._-]/g, '_')
        : String(Date.now());
    const filename = `amo_call_${safeId}.mp3`;

    const res = await googleTabService.sendToTab({
        action: 'googleTranscribeAudio',
        base64,
        mimeType: contentType.startsWith('audio/') ? contentType : 'audio/mpeg',
        filename,
        prompt: CALL_TRANSCRIBE_PROMPT
    });

    if (res.success && res.text) {
        pushResultToAmoTab(sourceTabId, recordUrl, res.text);
    }

    return res;
}
