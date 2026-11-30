import type { Client, ClientStatus, StatusConfig } from '../shared/types';
import { STATUS_CONFIG, STATUS_ORDER } from '../shared/statuses';
import { getIcon, getStatusIconBox } from '../shared/icons';

// ====RENDER CLIENTS=========================================

export interface ClientCallbacks {
    onStatusChange: (id: string, status: ClientStatus) => void;
    onDelete: (id: string) => void;
}

const BATCH_SIZE = 20;
const containerObservers = new WeakMap<HTMLElement, IntersectionObserver>();
let globalListenersBound = false;

function closeAllStatusDropdowns(): void {
    document.querySelectorAll('.custom-status-select.is-open').forEach((el) => {
        el.classList.remove('is-open');
        const menu = el.querySelector('.custom-status-select__menu');
        if (menu) menu.innerHTML = '';
    });
}

export function renderClients(
    container: HTMLElement,
    clients: Client[],
    searchQuery: string,
    baseUrl: string,
    callbacks: ClientCallbacks,
    statusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG,
    allowedStatuses: string[] = STATUS_ORDER
): void {
    if (!globalListenersBound) {
        document.addEventListener('click', (e) => {
            if (!(e.target as HTMLElement).closest('.custom-status-select')) {
                closeAllStatusDropdowns();
            }
        });
        container.addEventListener('scroll', closeAllStatusDropdowns, { passive: true });
        globalListenersBound = true;
    }

    const prevObserver = containerObservers.get(container);
    if (prevObserver) {
        prevObserver.disconnect();
        containerObservers.delete(container);
    }

    container.innerHTML = '';

    if (clients.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'clients-empty';
        empty.textContent = searchQuery
            ? `По запросу "${searchQuery}" ничего не найдено`
            : 'Нет клиентов';
        container.appendChild(empty);
        return;
    }

    const sorted = [...clients].sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    let renderedCount = 0;

    const renderNextBatch = () => {
        const batch = sorted.slice(renderedCount, renderedCount + BATCH_SIZE);
        if (batch.length === 0) return;

        const fragment = document.createDocumentFragment();
        batch.forEach((client) => {
            fragment.appendChild(
                renderClientItem(client, searchQuery, baseUrl, callbacks, statusConfig, allowedStatuses)
            );
        });

        container.appendChild(fragment);
        renderedCount += batch.length;
    };

    // Отрисовываем первые 20 карточек
    renderNextBatch();

    if (renderedCount < sorted.length) {
        const sentinel = document.createElement('div');
        sentinel.className = 'clients-sentinel';
        sentinel.innerHTML = `${getIcon('loading', 14)} <span>Загрузка...</span>`;
        container.appendChild(sentinel);

        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries[0]?.isIntersecting) return;

                sentinel.remove();
                renderNextBatch();

                if (renderedCount < sorted.length) {
                    container.appendChild(sentinel);
                } else {
                    observer.disconnect();
                    containerObservers.delete(container);
                }
            },
            {
                root: container,
                rootMargin: '80px'
            }
        );

        containerObservers.set(container, observer);
        observer.observe(sentinel);
    }
}

// ====RENDER CLIENT ITEM=====================================

function renderClientItem(
    client: Client,
    searchQuery: string,
    baseUrl: string,
    callbacks: ClientCallbacks,
    statusConfig: Record<ClientStatus, StatusConfig>,
    allowedStatuses: string[]
): HTMLElement {
    const config = statusConfig[client.status] || STATUS_CONFIG[client.status];

    const item = document.createElement('div');
    item.className = 'client-item';
    item.style.borderLeftColor = config.color;

    // 1. Слой удаления (прогресс-бар)
    const deleteOverlay = document.createElement('div');
    deleteOverlay.className = 'client-item__delete-overlay';

    const deleteText = document.createElement('span');
    deleteText.className = 'client-item__delete-text';
    deleteText.textContent = 'Удаление...';

    const deleteProgress = document.createElement('div');
    deleteProgress.className = 'client-item__delete-progress';

    deleteOverlay.appendChild(deleteProgress);
    deleteOverlay.appendChild(deleteText);
    item.appendChild(deleteOverlay);

    // 2. Имя + ссылка
    const nameWrapper = document.createElement('div');
    nameWrapper.className = 'client-name-wrapper';

    if (client.leadId) {
        const link = document.createElement('a');
        const cleanBase = baseUrl.replace(/\/+$/, '');
        link.href = cleanBase ? `${cleanBase}/leads/detail/${client.leadId}` : `/leads/detail/${client.leadId}`;
        link.className = 'client-link';
        link.title = 'Открыть сделку в amoCRM';
        link.target = '_blank';
        link.innerHTML = getIcon('externalLink', 13);
        nameWrapper.appendChild(link);
    }

    const name = document.createElement('span');
    name.className = 'client-name';
    name.title = client.name;

    if (searchQuery.trim()) {
        name.innerHTML = highlightText(escapeHtml(client.name), escapeHtml(searchQuery));
    } else {
        name.textContent = client.name;
    }

    nameWrapper.appendChild(name);
    item.appendChild(nameWrapper);

    // 3. Кастомный селект статуса (ленивое наполнение при клике)
    const dropdown = createCustomStatusSelect(
        client,
        callbacks.onStatusChange,
        statusConfig,
        allowedStatuses
    );
    item.appendChild(dropdown);

    // ==== ЛОГИКА УДЕРЖАНИЯ ДЛЯ УДАЛЕНИЯ ====

    let isHolding = false;
    let holdTimeout: ReturnType<typeof setTimeout>;
    let startX = 0;
    let startY = 0;

    const cancelHold = () => {
        isHolding = false;
        item.classList.remove('client-item--deleting');
        clearTimeout(holdTimeout);
    };

    const startHold = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (e.button !== 0 || target.closest('.custom-status-select') || target.closest('a')) {
            return;
        }

        isHolding = true;
        startX = e.clientX;
        startY = e.clientY;

        item.classList.add('client-item--deleting');

        holdTimeout = setTimeout(() => {
            if (isHolding) {
                isHolding = false;
                callbacks.onDelete(client.id);
            }
        }, 1200);
    };

    const onMouseMove = (e: MouseEvent) => {
        if (!isHolding) return;
        const distance = Math.sqrt(Math.pow(e.clientX - startX, 2) + Math.pow(e.clientY - startY, 2));
        if (distance > 10) {
            cancelHold();
        }
    };

    item.addEventListener('mousedown', startHold);
    item.addEventListener('mouseup', cancelHold);
    item.addEventListener('mouseleave', cancelHold);
    item.addEventListener('mousemove', onMouseMove);

    return item;
}

// ====CUSTOM STATUS SELECT===================================

function createCustomStatusSelect(
    client: Client,
    onStatusChange: (id: string, status: ClientStatus) => void,
    statusConfig: Record<ClientStatus, StatusConfig>,
    allowedStatuses: string[]
): HTMLElement {
    const currentConfig = statusConfig[client.status] || STATUS_CONFIG[client.status];

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-status-select';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-status-select__trigger';
    trigger.title = currentConfig.fullLabel;
    trigger.innerHTML = `
        ${getStatusIconBox(currentConfig, 18, 11)}
        <span class="custom-status-select__label">${escapeHtml(currentConfig.label)}</span>
        <span class="custom-status-select__arrow">${getIcon('chevronDown', 12)}</span>
    `;

    const menu = document.createElement('div');
    menu.className = 'custom-status-select__menu';

    const populateMenu = () => {
        menu.innerHTML = '';
        const availableStatuses = STATUS_ORDER.filter(
            (status) => allowedStatuses.includes(status) || status === client.status
        );

        availableStatuses.forEach((status) => {
            const cfg = statusConfig[status] || STATUS_CONFIG[status];
            const option = document.createElement('button');
            option.type = 'button';
            option.className = 'custom-status-select__option';
            if (status === client.status) {
                option.classList.add('is-selected');
            }

            option.innerHTML = `
                ${getStatusIconBox(cfg, 18, 11)}
                <span class="custom-status-select__option-text">${escapeHtml(cfg.fullLabel)}</span>
            `;

            option.addEventListener('click', (e) => {
                e.stopPropagation();
                closeAllStatusDropdowns();
                if (status !== client.status) {
                    onStatusChange(client.id, status);
                }
            });

            menu.appendChild(option);
        });
    };

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasOpen = wrapper.classList.contains('is-open');
        closeAllStatusDropdowns();

        if (!wasOpen) {
            populateMenu();
            wrapper.classList.add('is-open');

            const triggerRect = trigger.getBoundingClientRect();
            const menuRect = menu.getBoundingClientRect();
            const spaceBelow = window.innerHeight - triggerRect.bottom;

            const left = Math.max(8, triggerRect.right - menuRect.width);
            menu.style.left = `${left}px`;

            if (spaceBelow < menuRect.height + 12 && triggerRect.top > menuRect.height + 12) {
                menu.style.top = `${triggerRect.top - menuRect.height - 4}px`;
            } else {
                menu.style.top = `${triggerRect.bottom + 4}px`;
            }
        }
    });

    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);
    return wrapper;
}

// ====ESCAPE HTML============================================

function escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (match) => {
        const map: Record<string, string> = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        };
        return map[match];
    });
}

// ====HIGHLIGHT==============================================

function highlightText(text: string, query: string): string {
    if (!query.trim()) return text;

    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escapedQuery})`, 'gi');

    return text.replace(regex, '<span class="highlight">$1</span>');
}