import { parseJsonSafe } from '../utils/parse-json-safe';
import { GoogleAiTabService } from '../services/google-ai-tab.service';

export interface AiCompletionMessage {
    action: 'aiChatCompletion';
    payload: {
        baseUrl: string;
        apiKey: string;
        model: string;
        systemPrompt: string;
        userPrompt: string;
    };
}

let gigaChatTokenCache: {
    authKey: string;
    accessToken: string;
    expiresAt: number;
} | null = null;

async function getGigaChatAccessToken(rawAuthKey: string): Promise<string> {
    const cleanKey = rawAuthKey.replace(/^Basic\s+/i, '').trim();

    if (
        gigaChatTokenCache &&
        gigaChatTokenCache.authKey === cleanKey &&
        Date.now() < gigaChatTokenCache.expiresAt - 60_000
    ) {
        return gigaChatTokenCache.accessToken;
    }

    const res = await fetch("https://ngw.devices.sberbank.ru:9443/api/v2/oauth", {
        method: "POST",
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
            "RqUID": crypto.randomUUID(),
            "Authorization": `Basic ${cleanKey}`
        },
        body: "scope=GIGACHAT_API_PERS"
    });

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Ошибка OAuth GigaChat (HTTP ${res.status}): ${errText.slice(0, 180)}`);
    }

    const data = await parseJsonSafe<{ access_token?: string; expires_at?: number }>(
        res,
        'OAuth GigaChat'
    );

    if (!data.access_token) {
        throw new Error('GigaChat не вернул access_token.');
    }

    gigaChatTokenCache = {
        authKey: cleanKey,
        accessToken: data.access_token,
        expiresAt: data.expires_at || Date.now() + 29 * 60 * 1000
    };

    return data.access_token;
}

export async function handleAiChatCompletion(
    req: AiCompletionMessage
): Promise<{ success: boolean; content?: string; error?: string }> {
    const { baseUrl, apiKey, model, systemPrompt, userPrompt } = req.payload;
    const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
    const endpoint = `${cleanBaseUrl}/chat/completions`;
    const googleAiService = new GoogleAiTabService();

    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };

    if (cleanBaseUrl === 'google-ai-mode' || model === 'Google AI Mode') {
        const combinedPrompt = `${systemPrompt.trim()}\n\n${userPrompt.trim()}`;
        return googleAiService.askText(combinedPrompt);
    }

    if (cleanBaseUrl.includes('giga.chat') || cleanBaseUrl.includes('sberbank.ru')) {
        if (!apiKey || !apiKey.trim()) {
            return { success: false, error: 'Укажите Authorization key от GigaChat в Настройках.' };
        }
        const accessToken = await getGigaChatAccessToken(apiKey);
        headers['Authorization'] = `Bearer ${accessToken}`;
    } else if (apiKey && apiKey.trim()) {
        headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
            model,
            temperature: 0.2,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ]
        })
    });

    if (!res.ok) {
        if (res.status === 401) {
            gigaChatTokenCache = null;
            return { success: false, error: 'Неверный ключ авторизации (HTTP 401). Проверьте ключ в Настройках.' };
        }
        if (res.status === 429) {
            return { success: false, error: 'Превышен лимит частоты запросов (HTTP 429). Подождите 30 секунд.' };
        }
        const errText = await res.text().catch(() => '');
        return { success: false, error: `Ошибка API нейросети (HTTP ${res.status}): ${errText.slice(0, 200)}` };
    }

    const data = await parseJsonSafe<{
        choices?: Array<{ message?: { content?: string } }>;
    }>(res, `Chat API (${endpoint})`);

    const [firstChoice] = data.choices || [];
    const content = firstChoice?.message?.content;

    if (!content) {
        return { success: false, error: 'Модель не вернула текст ответа.' };
    }

    return { success: true, content };
}
