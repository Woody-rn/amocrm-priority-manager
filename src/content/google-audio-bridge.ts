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

function findGoogleInput(): HTMLElement | null {
    const candidates = Array.from(
        document.querySelectorAll<HTMLElement>('textarea, [contenteditable="true"]')
    ).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 40 && rect.height > 16;
    });

    if (candidates.length === 0) return null;
    return candidates[candidates.length - 1];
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

function clickGoogleSend(inputEl: HTMLElement): boolean {
    let root: HTMLElement | null = inputEl.parentElement;
    for (let i = 0; i < 10 && root && root !== document.body; i++) {
        const visibleButtons = Array.from(
            root.querySelectorAll<HTMLButtonElement>('button:not([disabled])')
        ).filter((btn) => {
            const r = btn.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
        });
        if (visibleButtons.length >= 3) break;
        root = root.parentElement;
    }

    const buttons = Array.from(
        (root || document.body).querySelectorAll<HTMLButtonElement>('button:not([disabled])')
    ).filter((btn) => {
        const r = btn.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const label = (btn.getAttribute('aria-label') || btn.title || '').toLowerCase();
        if (
            label.includes('голос') ||
            label.includes('микрофон') ||
            label.includes('voice') ||
            label.includes('mic') ||
            label.includes('добав') ||
            label.includes('загруз') ||
            label.includes('файл') ||
            label.includes('add') ||
            label.includes('upload')
        ) {
            return false;
        }
        return true;
    });

    const explicitSend = buttons.find((btn) => {
        const label = (btn.getAttribute('aria-label') || btn.title || '').toLowerCase();
        return label.includes('отправ') || label.includes('send') || label.includes('submit');
    });

    const targetBtn = explicitSend || buttons[buttons.length - 1];
    console.log(
        '[AMO Audio Bridge] send target:',
        targetBtn?.getAttribute('aria-label') || targetBtn?.title || targetBtn?.outerHTML.slice(0, 80)
    );

    if (targetBtn) {
        targetBtn.click();
        return true;
    }

    inputEl.focus();
    inputEl.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true })
    );
    return true;
}



function extractTextFromFolif(rawHtml: string, prompt: string): string {
    const cleaned = rawHtml.replace(/^\)\]\}'\s*/, '');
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
        .replace(/^Общее\s*\n+\s*\d+\s+файлов\s*\n*/i, '')
        .replace(/\n*(Показать все\s*Свернуть|Скопировано в буфер обмена|Поделиться\s*\n+Хороший ответ|Ответы ИИ могут содержать ошибки|AI responses may include mistakes)[\s\S]*$/i, '')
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

            const liveInput = findGoogleInput() || inputEl;
            console.log('[AMO Audio Bridge] отправляем промпт, причина:', reason, 'connected:', liveInput.isConnected);
            setInputText(liveInput, msg.prompt);

            setTimeout(() => {
                if (finished) return;
                const activeInput = findGoogleInput() || liveInput;
                if (activeInput instanceof HTMLTextAreaElement && !activeInput.value.trim()) {
                    setInputText(activeInput, msg.prompt);
                }
                const clicked = clickGoogleSend(activeInput);
                console.log('[AMO Audio Bridge] clickGoogleSend:', clicked);
            }, 350);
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
}

chrome.runtime.onMessage.addListener((incoming, _sender, sendResponse) => {
    if (incoming?.action !== 'googleTranscribeAudio') return false;

    void runAudioPrompt(incoming as TranscribeTabMessage)
        .then((res) => sendResponse(res))
        .catch((err: Error) => sendResponse({ success: false, error: err.message }));
    return true;
});
