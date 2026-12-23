interface TranscribeTabMessage {
    action: 'googleTranscribeAudio';
    base64: string;
    mimeType: string;
    filename: string;
    prompt: string;
}

function base64ToFile(base64: string, filename: string, mimeType: string): File {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], filename, { type: mimeType });
}

function setInputText(el: HTMLElement, text: string): void {
    el.focus();
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
        el.value = text;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
        el.innerText = text;
        el.dispatchEvent(
            new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
        );
    }
}


function findGoogleInput(): HTMLElement | null {
    const areas = Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea')).filter(
        (el) => !el.disabled && !el.hidden && el.getAttribute('aria-hidden') !== 'true'
    );

    const labeled = areas.filter(
        (el) => Boolean(el.placeholder?.trim() || el.getAttribute('aria-label')?.trim())
    );
    if (labeled.length > 0) {
        return labeled[labeled.length - 1];
    }

    if (areas.length > 0) {
        return areas[areas.length - 1];
    }

    const editables = Array.from(
        document.querySelectorAll<HTMLElement>('[contenteditable="true"]')
    ).filter((el) => el.getAttribute('aria-hidden') !== 'true');

    return editables.length > 0 ? editables[editables.length - 1] : null;
}

function findActiveSendButton(inputEl: HTMLElement): HTMLButtonElement | null {
    let root: HTMLElement | null = inputEl.parentElement;
    for (let i = 0; i < 10 && root && root !== document.body; i++) {
        if (root.querySelectorAll('button').length >= 3) break;
        root = root.parentElement;
    }

    const buttons = Array.from(
        (root || document.body).querySelectorAll<HTMLButtonElement>('button:not([disabled])')
    ).filter((btn) => {
        if (btn.hidden || btn.getAttribute('aria-hidden') === 'true') return false;
        const label = (btn.getAttribute('aria-label') || btn.title || '').toLowerCase();
        return !(label.includes('голос') ||
            label.includes('микрофон') ||
            label.includes('voice') ||
            label.includes('mic') ||
            label.includes('добав') ||
            label.includes('загруз') ||
            label.includes('файл') ||
            label.includes('add') ||
            label.includes('upload'));

    });

    const explicitSendList = buttons.filter((btn) => {
        const label = (btn.getAttribute('aria-label') || btn.title || '').toLowerCase();
        return (
            label.includes('отправ') ||
            label.includes('send') ||
            label.includes('submit') ||
            label.includes('задать') ||
            label.includes('спросить')
        );
    });

    return explicitSendList[explicitSendList.length - 1] || buttons[buttons.length - 1] || null;
}

function clickGoogleSend(
    inputEl: HTMLElement,
    filename: string,
    isFinished: () => boolean
): boolean {
    let attempts = 0;
    const maxAttempts = 6;

    const tryClick = () => {
        if (isFinished()) return;
        attempts += 1;

        const currentInput = findComposerInput(filename) || inputEl;
        if (
            attempts > 1 &&
            currentInput instanceof HTMLTextAreaElement &&
            currentInput.value.trim().length === 0
        ) {
            return;
        }

        const targetBtn = findActiveSendButton(currentInput);
        console.log(
            `[AMO Audio Bridge] попытка клика #${attempts}:`,
            targetBtn?.getAttribute('aria-label') || targetBtn?.title || 'не найдена'
        );

        if (targetBtn) {
            targetBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            targetBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            targetBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            targetBtn.click();
        }

        if (attempts < maxAttempts && !isFinished()) {
            setTimeout(tryClick, 450);
        }
    };

    tryClick();
    return true;
}

function findComposerInput(filename?: string): HTMLElement | null {
    if (filename) {
        const chipNode = Array.from(document.querySelectorAll<HTMLElement>('span, div')).find(
            (el) => el.childElementCount === 0 && el.textContent?.includes(filename)
        );
        let parent = chipNode?.parentElement || null;
        for (let i = 0; i < 8 && parent && parent !== document.body; i++) {
            const ta = parent.querySelector<HTMLTextAreaElement>('textarea:not([disabled])');
            if (ta && !ta.hidden && ta.getAttribute('aria-hidden') !== 'true') {
                return ta;
            }
            parent = parent.parentElement;
        }
    }
    return findGoogleInput();
}

function extractTextFromFolif(rawHtml: string, prompt: string): string {
    const cleaned = rawHtml.replace(/^\)]}'\s*/, '');
    const doc = new DOMParser().parseFromString(cleaned, 'text/html');
    doc.querySelectorAll('script, style, noscript, svg, template, button').forEach((n) =>
        n.remove()
    );

    doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, tr').forEach((el) => {
        el.append('\n');
    });

    const preferredText = (
        doc.querySelector('[data-container-id="main-col"], [role="region"], main')?.textContent || ''
    ).trim();
    const bodyText = (doc.body.textContent || '').trim();
    const sourceText = preferredText.length > 30 ? preferredText : bodyText;

    let text = sourceText
        .replace(/\r/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const promptLines = prompt
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    const tailAnchor = promptLines[promptLines.length - 1];

    if (tailAnchor) {
        let searchFrom = 0;
        let cutPos = -1;
        while (true) {
            const idx = text.indexOf(tailAnchor, searchFrom);
            if (idx === -1) break;
            const after = text.slice(idx + tailAnchor.length).replace(/^["'»”\s]+/, '').trim();
            if (after.length > 20) {
                cutPos = idx + tailAnchor.length;
            }
            searchFrom = idx + tailAnchor.length;
        }
        if (cutPos !== -1) {
            text = text.slice(cutPos).replace(/^["'»”\s]+/, '');
        }
    }

    text = text
        .replace(/^(Общее|Shared)\s*\n+\s*\d+\s+(файлов|файла|файл|files?)\s*\n*/i, '')
        .replace(
            /\n*(Показать все\s*Свернуть|Show all\s*Show less|Скопировано в буфер обмена|Copied to clipboard|Поделиться\s*\n+Хороший ответ|Share\s*\n+Good response|Ответы ИИ могут содержать ошибки|AI responses may include mistakes)[\s\S]*$/i,
            ''
        )
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    console.log('[AMO Audio Bridge] sample:', text.slice(0, 220));
    return text;
}



function runAudioPrompt(
    msg: TranscribeTabMessage
): Promise<{ success: boolean; text?: string; error?: string }> {
    return new Promise((resolve) => {
        const inputEl = findGoogleInput();
        console.log('[AMO Audio Bridge] inputEl:', inputEl);
        if (!inputEl) {
            resolve({
                success: false,
                error: 'На вкладке поиска не найдено поле ввода AI Mode.'
            });
            return;
        }

        let finished = false;
        let sent = false;

        const cleanup = () => {
            finished = true;
            clearTimeout(totalTimer);
            clearTimeout(uploadFallbackTimer);
            window.removeEventListener('message', onWindowMessage);
            window.postMessage(
                { source: 'AMO_AUDIO_BRIDGE_ARM', armed: false },
                window.location.origin
            );
        };

        const sendPromptNow = (reason: string) => {
            if (sent || finished) return;
            sent = true;
            reportStage('Отправка промпта...');

            const liveInput = findGoogleInput() || inputEl;
            console.log('[AMO Audio Bridge] отправляем промпт, причина:', reason);
            setInputText(liveInput, msg.prompt);

            queueMicrotask(() => {
                if (finished) return;
                const activeInput = findGoogleInput() || liveInput;
                if (activeInput instanceof HTMLTextAreaElement && !activeInput.value.trim()) {
                    setInputText(activeInput, msg.prompt);
                }
                const clicked = clickGoogleSend(activeInput, msg.filename, () => finished);
                console.log('[AMO Audio Bridge] clickGoogleSend:', clicked);
                reportStage('Ждём ответ...');
            });
        };

        const totalTimer = setTimeout(() => {
            if (finished) return;
            cleanup();
            resolve({ success: false, error: 'Превышено время ожидания ответа (90 сек.).' });
        }, 90_000);

        const uploadFallbackTimer = setTimeout(() => {
            sendPromptNow('fallback-timer');
        }, 6_000);

        const onWindowMessage = (event: MessageEvent) => {
            if (event.source !== window || event.origin !== window.location.origin) return;
            const data = event.data;
            if (data?.source !== 'AMO_AUDIO_INTERCEPTOR') return;

            console.log('[AMO Audio Bridge] событие перехватчика:', data.event, data.status ?? '');

            if (data.event === 'uploaded') {
                clearTimeout(uploadFallbackTimer);
                setTimeout(() => sendPromptNow('crupload-done'), 400);
                return;
            }

            if (data.event === 'error') {
                cleanup();
                resolve({ success: false, error: data.error || 'Ошибка чтения ответа.' });
                return;
            }

            if (data.event === 'folif') {
                const rawLen = String(data.rawHtml || '').length;
                const parsed = extractTextFromFolif(String(data.rawHtml || ''), msg.prompt);
                console.log('[AMO Audio Bridge] folif rawLen:', rawLen, 'parsedLen:', parsed.length);
                if (!parsed) return;
                cleanup();
                resolve({ success: true, text: parsed });
            }
        };

        window.addEventListener('message', onWindowMessage);
        window.postMessage(
            { source: 'AMO_AUDIO_BRIDGE_ARM', armed: true },
            window.location.origin
        );

        const audioFile = base64ToFile(msg.base64, msg.filename, msg.mimeType);
        const dt = new DataTransfer();
        dt.items.add(audioFile);
        inputEl.focus();
        const notCanceled = inputEl.dispatchEvent(
            new ClipboardEvent('paste', {
                bubbles: true,
                cancelable: true,
                clipboardData: dt
            })
        );
        console.log('[AMO Audio Bridge] paste audio size:', audioFile.size, 'accepted:', !notCanceled);
    });

    function reportStage(stage: string): void {
        console.log('[AMO Audio Bridge]', stage);
        void chrome.runtime.sendMessage({ action: 'transcribeProgress', stage }).catch(() => {});
    }
}

interface AskTextTabMessage {
    action: 'googleAskText';
    prompt: string;
}

function attachFileToGoogle(inputEl: HTMLElement, file: File): boolean {
    let root: HTMLElement | null = inputEl.parentElement;
    for (let i = 0; i < 8 && root && root !== document.body; i++) {
        const fileInput = root.querySelector<HTMLInputElement>('input[type="file"]');
        if (fileInput) {
            const dt = new DataTransfer();
            dt.items.add(file);
            fileInput.files = dt.files;
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        root = root.parentElement;
    }

    const globalFileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (globalFileInput) {
        const dt = new DataTransfer();
        dt.items.add(file);
        globalFileInput.files = dt.files;
        globalFileInput.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }

    const dt = new DataTransfer();
    dt.items.add(file);
    inputEl.focus();
    return inputEl.dispatchEvent(
        new ClipboardEvent('paste', {
            bubbles: true,
            cancelable: true,
            clipboardData: dt
        })
    );
}

function runTextPrompt(
    msg: AskTextTabMessage
): Promise<{ success: boolean; text?: string; error?: string }> {
    return new Promise((resolve) => {
        const inputEl = findGoogleInput();
        if (!inputEl) {
            resolve({
                success: false,
                error: 'На вкладке поиска Google не найдено поле ввода AI Mode.'
            });
            return;
        }

        const filename = `amo_context_${Date.now()}.txt`;
        const shortInstruction = `Изучи прикреплённый файл ${filename} и выполни инструкцию из него. Верни только итоговый ответ без лишних пояснений.`;

        let finished = false;
        let sent = false;

        const cleanup = () => {
            finished = true;
            clearTimeout(totalTimer);
            clearTimeout(uploadFallbackTimer);
            window.removeEventListener('message', onWindowMessage);
            window.postMessage(
                { source: 'AMO_AUDIO_BRIDGE_ARM', armed: false },
                window.location.origin
            );
        };

        const sendPromptNow = () => {
            if (sent || finished) return;
            sent = true;

            const liveInput = findComposerInput(filename) || findGoogleInput() || inputEl;
            setInputText(liveInput, shortInstruction);

            queueMicrotask(() => {
                if (finished) return;
                const activeInput = findComposerInput(filename) || findGoogleInput() || liveInput;
                if (activeInput instanceof HTMLTextAreaElement && !activeInput.value.trim()) {
                    setInputText(activeInput, shortInstruction);
                }
                clickGoogleSend(activeInput, filename, () => finished);
            });
        };

        const totalTimer = setTimeout(() => {
            if (finished) return;
            cleanup();
            resolve({ success: false, error: 'Превышено время ожидания ответа от Google AI (90 сек.).' });
        }, 90_000);

        const uploadFallbackTimer = setTimeout(() => {
            sendPromptNow();
        }, 5_000);

        const onWindowMessage = (event: MessageEvent) => {
            if (event.source !== window || event.origin !== window.location.origin) return;
            const data = event.data;
            if (data?.source !== 'AMO_AUDIO_INTERCEPTOR') return;

            if (data.event === 'uploaded') {
                clearTimeout(uploadFallbackTimer);
                setTimeout(() => sendPromptNow(), 400);
                return;
            }

            if (data.event === 'error') {
                cleanup();
                resolve({ success: false, error: data.error || 'Ошибка чтения ответа Google AI.' });
                return;
            }

            if (data.event === 'folif') {
                const parsed = extractTextFromFolif(String(data.rawHtml || ''), shortInstruction);
                if (!parsed) return;
                cleanup();
                resolve({ success: true, text: parsed });
            }
        };

        window.addEventListener('message', onWindowMessage);
        window.postMessage(
            { source: 'AMO_AUDIO_BRIDGE_ARM', armed: true },
            window.location.origin
        );

        const textFile = new File([msg.prompt], filename, { type: 'text/plain;charset=utf-8' });
        attachFileToGoogle(inputEl, textFile);
    });
}

chrome.runtime.onMessage.addListener((incoming, _sender, sendResponse) => {
    if (incoming?.action === 'googlePing') {
        sendResponse({ alive: true, visible: document.visibilityState === 'visible' });
        return false;
    }
    if (incoming?.action === 'googleAskText') {
        void runTextPrompt(incoming as AskTextTabMessage)
            .then((res) => sendResponse(res))
            .catch((err: Error) => sendResponse({ success: false, error: err.message }));
        return true;
    }
    if (incoming?.action !== 'googleTranscribeAudio') return false;

    void runAudioPrompt(incoming as TranscribeTabMessage)
        .then((res) => sendResponse(res))
        .catch((err: Error) => sendResponse({ success: false, error: err.message }));
    return true;
});



