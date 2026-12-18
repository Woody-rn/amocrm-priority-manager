import { getIcon } from '../../shared/icons';

export function showOptionsToast(message: string): void {
    document.querySelector('.options-toast')?.remove();
    const toast = document.createElement('div');
    toast.className = 'options-toast';
    toast.innerHTML = `${getIcon('checkCircle', 16)} <span>${message}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
}