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

async function handleAiChatCompletion(
    req: AiCompletionMessage
): Promise<{ success: boolean; content?: string; error?: string }> {
    const { baseUrl, apiKey, model, systemPrompt, userPrompt } = req.payload;
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };

    if (apiKey && apiKey.trim()) {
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
            return { success: false, error: 'Неверный API-ключ (HTTP 401). Проверьте ключ в Настройках.' };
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
