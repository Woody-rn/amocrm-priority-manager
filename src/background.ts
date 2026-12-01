// ====BACKGROUND SERVICE WORKER===============================

interface AiCompletionMessage {
    action: 'aiChatCompletion';
    payload: {
        baseUrl: string;
        apiKey: string;
        model: string;
        systemPrompt: string;
        userPrompt: string;
    };
}

// Кэш временного OAuth-токена GigaChat (действует 30 минут)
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

    const res = await fetch('https://ngw.devices.sberbank.ru:9443/api/v2/oauth', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'application/json',
            'RqUID': crypto.randomUUID(),
            'Authorization': `Basic ${cleanKey}`
        },
        body: 'scope=GIGACHAT_API_PERS'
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

chrome.runtime.onMessage.addListener((incomingMessage, _sender, sendResponse) => {
    if (incomingMessage.action === 'openHelp') {
        void chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#features') });
        sendResponse({ success: true });
        return true;
    }

    if (incomingMessage.action === 'aiChatCompletion') {
        void handleAiChatCompletion(incomingMessage as AiCompletionMessage)
            .then((result) => sendResponse(result))
            .catch((err: Error) => sendResponse({ success: false, error: err.message }));
        return true;
    }

    return false;
});

async function parseJsonSafe<T>(res: Response, stepName: string): Promise<T> {
    const raw = await res.text();
    try {
        return JSON.parse(raw) as T;
    } catch {
        const snippet = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        throw new Error(`[${stepName}] Сервер вернул HTML вместо JSON (HTTP ${res.status}): ${snippet}`);
    }
}

async function handleAiChatCompletion(
    req: AiCompletionMessage
): Promise<{ success: boolean; content?: string; error?: string }> {
    const { baseUrl, apiKey, model, systemPrompt, userPrompt } = req.payload;
    const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
    const endpoint = `${cleanBaseUrl}/chat/completions`;

    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };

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

    const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
    };

    const [firstChoice] = data.choices || [];
    const content = firstChoice?.message?.content;

    if (!content) {
        return { success: false, error: 'Модель не вернула текст ответа.' };
    }

    return { success: true, content };
}

// ====WEB NAVIGATION (SPA ROUTING)===========================

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (details.frameId !== 0) return;
    if (!details.url.includes('amocrm.ru')) return;

    chrome.tabs.sendMessage(details.tabId, {
        action: 'urlChanged',
        url: details.url
    }).catch(() => {
        // Игнорируем ошибку, если content script еще не загрузился
    });
});
