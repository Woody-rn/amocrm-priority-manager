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
import {
    handleNostroyCheckInn,
    type NostroyCheckMessage
} from './handlers/nostroy.handler';
import {
    handleNoprizCheckInn,
    type NoprizCheckMessage
} from './handlers/nopriz.handler';
import {
    handleFsaCheckInn,
    type FsaCheckMessage
} from './handlers/fsa.handler';



type MessageHandler = (
    message: Record<string, unknown>,
    sender: chrome.runtime.MessageSender
) => Promise<unknown>;

const ACTION_HANDLERS: Record<string, MessageHandler> = {
    openHelp: async () => {
        await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#features') });
        return { success: true };
    },

    aiChatCompletion: (msg) =>
        handleAiChatCompletion(msg as unknown as AiCompletionMessage),

    transcribeCallRecord: (msg, sender) => {
        const typed = msg as unknown as TranscribeCallMessage;
        return handleTranscribeCallRecord(typed.recordUrl, sender.tab?.id);
    },

    kodeksCheckInn: (msg) => {
        const typed = msg as unknown as KodeksCheckSingleMessage;
        return handleKodeksCheckInn(typed.inn);
    },

    kodeksStartBatch: (msg) => {
        const inns = Array.isArray(msg.inns) ? (msg.inns as string[]) : [];
        const silent = Boolean(msg.silent);
        return startKodeksBatch(inns, silent);
    },

    kodeksStopBatch: () => stopKodeksBatch(),

    nostroyCheckInn: (msg) => {
        const typed = msg as unknown as NostroyCheckMessage;
        return handleNostroyCheckInn(typed.inn, Boolean(typed.force));
    },
    noprizCheckInn: (msg) => {
        const typed = msg as unknown as NoprizCheckMessage;
        return handleNoprizCheckInn(typed.inn, Boolean(typed.force));
    },
    fsaCheckInn: (msg) => {
        const typed = msg as unknown as FsaCheckMessage;
        return handleFsaCheckInn(typed.inn, Boolean(typed.force));
    },
};

chrome.runtime.onMessage.addListener((incomingMessage, sender, sendResponse) => {
    const action = typeof incomingMessage?.action === 'string' ? incomingMessage.action : '';
    const handler = ACTION_HANDLERS[action];

    if (!handler) {
        return false;
    }

    void handler(incomingMessage as Record<string, unknown>, sender)
        .then((result) => sendResponse(result))
        .catch((err: Error) => sendResponse({ success: false, error: err.message }));

    return true;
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
