import { getIcon } from '../shared/icons';

export class SyncToast {
    private el: HTMLElement | null = null;
    private hideTimer: ReturnType<typeof setTimeout> | null = null;

    showProgress(text: string): void {
        this.clearTimer();
        const toast = this.ensureElement();
        toast.className = 'amo-sync-toast amo-sync-toast--loading';
        toast.innerHTML = `${getIcon('loading', 16)} <span>${text}</span>`;
    }

    showSuccess(text: string, autoHideMs = 4000): void {
        this.clearTimer();
        const toast = this.ensureElement();
        toast.className = 'amo-sync-toast amo-sync-toast--success';
        toast.innerHTML = `${getIcon('checkCircle', 16)} <span>${text}</span>`;

        this.hideTimer = setTimeout(() => this.hide(), autoHideMs);
    }

    showError(text: string, autoHideMs = 6000): void {
        this.clearTimer();
        const toast = this.ensureElement();
        toast.className = 'amo-sync-toast amo-sync-toast--error';
        toast.innerHTML = `${getIcon('warning', 16)} <span>${text}</span>`;

        this.hideTimer = setTimeout(() => this.hide(), autoHideMs);
    }

    hide(): void {
        this.clearTimer();
        this.el?.remove();
        this.el = null;
    }

    private ensureElement(): HTMLElement {
        if (!this.el) {
            this.el = document.createElement('div');
            document.body.appendChild(this.el);
        }
        return this.el;
    }

    private clearTimer(): void {
        if (this.hideTimer) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
    }

    showInfo(text: string, autoHideMs = 3500): void {
        this.clearTimer();
        const toast = this.ensureElement();
        toast.className = 'amo-sync-toast amo-sync-toast--info';
        toast.innerHTML = `${getIcon('info', 16)} <span>${text}</span>`;

        this.hideTimer = setTimeout(() => this.hide(), autoHideMs);
    }
}
