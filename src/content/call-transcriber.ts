import { getIcon } from '../shared/icons';

const transcriptCache = new Map<string, string>();
const BUTTON_CLASS = 'amo-call-transcribe-btn';
const CARD_CLASS = 'amo-call-transcript-card';

let activeTranscribeBtn: HTMLButtonElement | null = null;
let activeTranscribeLink: HTMLAnchorElement | null = null;
let activeTranscribeUrl: string | null = null;

chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.action === 'transcribeProgress' && activeTranscribeBtn && msg.stage) {
        setTranscribeBtnLabel(activeTranscribeBtn, String(msg.stage), true);
    }

    if (msg?.action === 'transcribeResult' && msg.text && msg.recordUrl) {
        const url = String(msg.recordUrl);
        const text = String(msg.text);
        transcriptCache.set(url, text);

        const targetLink = activeTranscribeLink || findLinkByRecordUrl(url);
        if (activeTranscribeBtn) {
            activeTranscribeBtn.disabled = false;
            setTranscribeBtnLabel(activeTranscribeBtn, 'ИИ расшифровка');
        }
        activeTranscribeBtn = null;
        activeTranscribeLink = null;
        activeTranscribeUrl = null;

        if (targetLink) {
            renderInlineTranscriptCard(targetLink, text);
        }
    }
});

function findLinkByRecordUrl(recordUrl: string): HTMLAnchorElement | null {
    const links = document.querySelectorAll<HTMLAnchorElement>(
        '.feed-note__call-content a[title="Скачать"][href*="sipuni.com"]'
    );
    return Array.from(links).find((l) => l.href === recordUrl) || null;
}

function setTranscribeBtnLabel(btn: HTMLButtonElement, label: string, spinning = false): void {
    const iconName = spinning ? 'reset' : 'statusNew';
    btn.innerHTML = `<span class="amo-call-transcribe-btn__icon ${spinning ? 'is-spinning' : ''}">${getIcon(iconName, 12)}</span><span>${label}</span>`;
}

export function attachCallTranscribeButtons(root: ParentNode = document): void {
    const links = root.querySelectorAll<HTMLAnchorElement>(
        '.feed-note__call-content a[title="Скачать"][href*="sipuni.com"]'
    );

    links.forEach((link) => {
        if (link.nextElementSibling?.classList.contains(BUTTON_CLASS)) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = BUTTON_CLASS;
        btn.title = 'Получить краткую ИИ-расшифровку звонка';
        setTranscribeBtnLabel(btn, 'ИИ расшифровка');

        btn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();

            const recordUrl = link.href;
            if (!recordUrl) return;

            const cached = transcriptCache.get(recordUrl);
            if (cached) {
                renderInlineTranscriptCard(link, cached);
                return;
            }

            if (btn.disabled) return;
            btn.disabled = true;
            activeTranscribeBtn = btn;
            activeTranscribeLink = link;
            activeTranscribeUrl = recordUrl;
            setTranscribeBtnLabel(btn, 'Расшифровываем...', true);

            try {
                const res = (await chrome.runtime.sendMessage({
                    action: 'transcribeCallRecord',
                    recordUrl
                })) as { success: boolean; text?: string; error?: string } | undefined;

                if (activeTranscribeUrl !== recordUrl) return;

                if (res?.success && res.text) {
                    transcriptCache.set(recordUrl, res.text);
                    renderInlineTranscriptCard(link, res.text);
                } else if (res?.error) {
                    alert(res.error);
                }
            } catch (err) {
                if (activeTranscribeUrl === recordUrl) {
                    alert(`Ошибка расширения: ${(err as Error).message}`);
                }
            } finally {
                if (activeTranscribeUrl === recordUrl) {
                    activeTranscribeUrl = null;
                    activeTranscribeBtn = null;
                    activeTranscribeLink = null;
                    btn.disabled = false;
                    setTranscribeBtnLabel(btn, 'ИИ расшифровка');
                }
            }
        });

        link.insertAdjacentElement('afterend', btn);
    });
}

function autoResizeTextarea(textarea: HTMLTextAreaElement): void {
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 56), 240)}px`;
}

function renderInlineTranscriptCard(link: HTMLAnchorElement, text: string): void {
    const noteBody =
        link.closest<HTMLElement>('.feed-note__body') ||
        link.closest<HTMLElement>('.feed-note__call-content')?.parentElement;
    if (!noteBody) return;

    let card = noteBody.querySelector<HTMLElement>(`.${CARD_CLASS}`);
    if (!card) {
        card = document.createElement('div');
        card.className = CARD_CLASS;
        card.innerHTML = `
            <div class="amo-call-transcript-card__header">
                <span class="amo-call-transcript-card__title">
                    ${getIcon('statusNew', 13)}
                    <span>ИИ расшифровка</span>
                </span>
                <div class="amo-call-transcript-card__actions">
                    <button type="button" class="amo-call-transcript-card__copy">Копировать</button>
                    <button type="button" class="amo-call-transcript-card__close" title="Скрыть">✕</button>
                </div>
            </div>
            <textarea class="amo-call-transcript-card__textarea" rows="3"></textarea>
        `;

        card.addEventListener('click', (e) => e.stopPropagation());

        const textarea = card.querySelector(
            '.amo-call-transcript-card__textarea'
        ) as HTMLTextAreaElement;
        textarea.addEventListener('input', () => autoResizeTextarea(textarea));

        const copyBtn = card.querySelector(
            '.amo-call-transcript-card__copy'
        ) as HTMLButtonElement;
        copyBtn.addEventListener('click', async () => {
            await navigator.clipboard.writeText(textarea.value);
            copyBtn.textContent = 'Скопировано ✓';
            setTimeout(() => {
                copyBtn.textContent = 'Копировать';
            }, 1800);
        });

        card.querySelector('.amo-call-transcript-card__close')?.addEventListener('click', () => {
            card?.remove();
        });

        noteBody.appendChild(card);
    }

    const textarea = card.querySelector(
        '.amo-call-transcript-card__textarea'
    ) as HTMLTextAreaElement;
    textarea.value = text;
    autoResizeTextarea(textarea);
}
