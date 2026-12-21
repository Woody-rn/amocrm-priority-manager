import type { KodeksBatchState } from '../shared/types';
import { getIcon } from '../shared/icons';
import { KODEKS_CONFIG } from '../shared/constants';

export class SyncToast {
    private container: HTMLElement | null = null;
    private amoEl: HTMLElement | null = null;
    private kodeksEl: HTMLElement | null = null;
    private hideTimer: ReturnType<typeof setTimeout> | null = null;

    showProgress(text: string): void {
        this.clearTimer();
        const toast = this.ensureAmoElement();
        toast.className = 'amo-sync-toast amo-sync-toast--loading';
        toast.innerHTML = `${getIcon('loading', 16)} <span>${text}</span>`;
    }

    showSuccess(text: string, autoHideMs = 4000): void {
        this.clearTimer();
        const toast = this.ensureAmoElement();
        toast.className = 'amo-sync-toast amo-sync-toast--success';
        toast.innerHTML = `${getIcon('checkCircle', 16)} <span>${text}</span>`;

        this.hideTimer = setTimeout(() => this.hide(), autoHideMs);
    }

    showError(text: string, autoHideMs = 6000): void {
        this.clearTimer();
        const toast = this.ensureAmoElement();
        toast.className = 'amo-sync-toast amo-sync-toast--error';
        toast.innerHTML = `${getIcon('warning', 16)} <span>${text}</span>`;

        this.hideTimer = setTimeout(() => this.hide(), autoHideMs);
    }

    showInfo(text: string, autoHideMs = 3500): void {
        this.clearTimer();
        const toast = this.ensureAmoElement();
        toast.className = 'amo-sync-toast amo-sync-toast--info';
        toast.innerHTML = `${getIcon('info', 16)} <span>${text}</span>`;

        this.hideTimer = setTimeout(() => this.hide(), autoHideMs);
    }

    hide(): void {
        this.clearTimer();
        this.amoEl?.remove();
        this.amoEl = null;
        this.cleanupContainerIfEmpty();
    }

    updateKodeksBatch(state: KodeksBatchState | null | undefined, onStop: () => void): void {
        if (!state) {
            this.kodeksEl?.remove();
            this.kodeksEl = null;
            this.cleanupContainerIfEmpty();
            return;
        }

        const toast = this.ensureKodeksElement();

        if (state.isRunning) {
            const current = Math.min(state.processed + 1, state.total);
            toast.className = 'amo-sync-toast amo-sync-toast--loading';
            toast.innerHTML = `
                ${getIcon('loading', 16)}
                <span>Кодекс: проверяем ${current} из ${state.total} (ИНН ${state.currentInn || '...'})</span>
                <button type="button" class="amo-toast-stop-btn">Стоп</button>
            `;
            toast.querySelector('.amo-toast-stop-btn')?.addEventListener('click', onStop);
        } else if (state.error) {
            toast.className = 'amo-sync-toast amo-sync-toast--error';
            const loginLink = state.authRequired
                ? `<a href="${KODEKS_CONFIG.baseUrl}/monitoring" target="_blank" rel="noopener noreferrer" style="color: #fff; text-decoration: underline; margin-left: 6px; font-weight: 600;">Войти</a>`
                : '';
            toast.innerHTML = `${getIcon('warning', 16)} <span>Кодекс: ${state.error}</span>${loginLink}`;
        }
        else {
            toast.className = 'amo-sync-toast amo-sync-toast--success';
            toast.innerHTML = `${getIcon('checkCircle', 16)} <span>Кодекс: проверено ${state.processed} из ${state.total}</span>`;
        }
    }

    private ensureContainer(): HTMLElement {
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.className = 'amo-bottom-toasts';
            document.body.appendChild(this.container);
        }
        return this.container;
    }

    private ensureAmoElement(): HTMLElement {
        if (!this.amoEl) {
            this.amoEl = document.createElement('div');
            this.ensureContainer().appendChild(this.amoEl);
        }
        return this.amoEl;
    }

    private ensureKodeksElement(): HTMLElement {
        if (!this.kodeksEl) {
            this.kodeksEl = document.createElement('div');
            this.ensureContainer().appendChild(this.kodeksEl);
        }
        return this.kodeksEl;
    }

    private cleanupContainerIfEmpty(): void {
        if (this.container && this.container.children.length === 0) {
            this.container.remove();
            this.container = null;
        }
    }

    private clearTimer(): void {
        if (this.hideTimer) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
    }
}
