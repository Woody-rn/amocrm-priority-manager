import { handleAiChatCompletion, type AiCompletionMessage } from './handlers/ai-chat.handler';
import {
    handleKodeksCheckInn,
    startKodeksBatch,
    stopKodeksBatch,
    type KodeksCheckSingleMessage
} from './handlers/kodeks.handler';
import {
    handleTranscribeCallRecord,
    type TranscribeCallMessage
} from './handlers/call-transcribe.handler';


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

    if (incomingMessage.action === 'transcribeCallRecord') {
        const msg = incomingMessage as TranscribeCallMessage;
        void handleTranscribeCallRecord(msg.recordUrl, _sender.tab?.id)
            .then((result) => sendResponse(result))
            .catch((err: Error) => sendResponse({ success: false, error: err.message }));
        return true;
    }


    if (incomingMessage.action === 'kodeksCheckInn') {
        const msg = incomingMessage as KodeksCheckSingleMessage;
        void handleKodeksCheckInn(msg.inn)
            .then((result) => sendResponse(result))
            .catch((err: Error) => sendResponse({ success: false, error: err.message }));
        return true;
    }

    if (incomingMessage.action === 'kodeksStartBatch') {
        const inns = Array.isArray(incomingMessage.inns) ? (incomingMessage.inns as string[]) : [];
        const silent = Boolean(incomingMessage.silent);
        void startKodeksBatch(inns, silent)
            .then((result) => sendResponse(result))
            .catch((err: Error) => sendResponse({ success: false, error: err.message }));
        return true;
    }

    if (incomingMessage.action === 'kodeksStopBatch') {
        void stopKodeksBatch().then((result) => sendResponse(result));
        return true;
    }

    return false;
});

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
