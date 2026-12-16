const transcriptCache = new Map<string, string>();
const BUTTON_CLASS = 'amo-call-transcribe-btn';
const MODAL_ID = 'amo-call-transcript-modal';

export function attachCallTranscribeButtons(root: ParentNode = document): void {
    const links = root.querySelectorAll<HTMLAnchorElement>(
        '.feed-note__call-content a[title="Скачать"][href*="sipuni.com"]'
    );


    links.forEach((link) => {
        if (link.nextElementSibling?.classList.contains(BUTTON_CLASS)) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = BUTTON_CLASS;
        btn.textContent = 'ИИ расшифровка';

        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();

            const recordUrl = link.href;
            if (!recordUrl) return;

            const cached = transcriptCache.get(recordUrl);
            if (cached) {
                openTranscriptModal(cached);
                return;
            }

            if (btn.disabled) return;
            btn.disabled = true;
            btn.textContent = 'Расшифровываем...';

            try {
                const res = (await chrome.runtime.sendMessage({
                    action: 'transcribeCallRecord',
                    recordUrl
                })) as { success: boolean; text?: string; error?: string } | undefined;

                if (res?.success && res.text) {
                    transcriptCache.set(recordUrl, res.text);
                    openTranscriptModal(res.text);
                } else {
                    alert(res?.error || 'Не удалось расшифровать запись.');
                }
            } catch (err) {
                alert(`Ошибка расширения: ${(err as Error).message}`);
            } finally {
                btn.disabled = false;
                btn.textContent = 'ИИ расшифровка';
            }
        });

        link.insertAdjacentElement('afterend', btn);
    });
}

function openTranscriptModal(text: string): void {
    document.getElementById(MODAL_ID)?.remove();

    const overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.className = 'amo-transcript-overlay';

    overlay.innerHTML = `
        <div class="amo-transcript-dialog" role="dialog" aria-modal="true">
            <div class="amo-transcript-header">
                <span>ИИ расшифровка звонка</span>
                <button type="button" class="amo-transcript-close" title="Закрыть">✕</button>
            </div>
            <textarea class="amo-transcript-textarea" rows="10"></textarea>
            <div class="amo-transcript-actions">
                <button type="button" class="amo-transcript-copy">Копировать</button>
                <button type="button" class="amo-transcript-done">Закрыть</button>
            </div>
        </div>
    `;

    const textarea = overlay.querySelector('.amo-transcript-textarea') as HTMLTextAreaElement;
    textarea.value = text;

    const close = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
    };

    const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') close();
    };

    overlay.addEventListener('click', (ev) => {
        if (ev.target === overlay) close();
    });
    overlay.querySelector('.amo-transcript-close')?.addEventListener('click', close);
    overlay.querySelector('.amo-transcript-done')?.addEventListener('click', close);

    const copyBtn = overlay.querySelector('.amo-transcript-copy') as HTMLButtonElement;
    copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(textarea.value);
        copyBtn.textContent = 'Скопировано ✓';
        setTimeout(() => {
            copyBtn.textContent = 'Копировать';
        }, 1800);
    });

    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(overlay);
    textarea.focus();
}
