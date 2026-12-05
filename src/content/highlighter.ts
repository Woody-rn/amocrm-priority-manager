import type { Client, ClientStatus, KodeksCheckResult, KodeksRegistryMap, StatusConfig } from '../shared/types';
import { KODEKS_CONFIG } from '../shared/constants';
import { STATUS_CONFIG } from '../shared/statuses';
import { getIcon } from '../shared/icons';
import { getAccessibleTextColor, hexToRgba } from '../shared/utils/color-math';
import type { PageType } from '../shared/constants';


// ====HIGHLIGHTER=============================================

export class Highlighter {
    private readonly BASE_CLASS = 'priority-client';
    private readonly BADGE_CLASS = 'priority-badge';
    private readonly BADGE_FIXED_CLASS = 'priority-badge-fixed';
    private readonly COUNT_BADGE_CLASS = 'priority-deal-count';
    private readonly BADGES_WRAPPER_CLASS = 'priority-badges-wrapper';

    private statusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG;
    private highlightOpacity = 0.15;
    private kodeksRegistry: KodeksRegistryMap = {};

    private pageType: PageType | null = null;

    private showKodeksInTodo = true;

    setPageType(pageType: PageType | null): void {
        this.pageType = pageType;
    }

    setShowKodeksInTodo(show: boolean): void {
        this.showKodeksInTodo = show;
    }

    setKodeksRegistry(registry: KodeksRegistryMap): void {
        this.kodeksRegistry = registry;
    }

    setStatusConfig(config: Record<ClientStatus, StatusConfig>): void {
        this.statusConfig = config;
    }

    setHighlightOpacity(opacity: number): void {
        this.highlightOpacity = Math.max(0, Math.min(0.4, opacity));
    }

    apply(
        element: HTMLElement,
        status: ClientStatus,
        client: Client | null,
        clientName: string,
        otherDealsCount: number = 0,
        leadId: string | null = null
    ): void {
        this.clear(element);

        const config = this.statusConfig[status];
        element.classList.add(this.BASE_CLASS, config.className);

        if (this.highlightOpacity > 0) {
            const alpha =
                status === 'unclear'
                    ? Math.min(0.6, this.highlightOpacity * 2.2)
                    : status === 'wild'
                        ? Math.min(0.6, this.highlightOpacity * 1.3)
                        : this.highlightOpacity;

            element.style.setProperty('background-color', hexToRgba(config.color, alpha), 'important');
            element.style.setProperty('border-radius', '8px', 'important');
        }

        const isTextarea = element.tagName === 'TEXTAREA' || element.tagName === 'INPUT';

        if (isTextarea) {
            this.addFixedBadgeWithCount(element, status, client, otherDealsCount);
        } else {
            this.addInlineBadge(element, status, client);
            if (otherDealsCount > 0) {
                this.addInlineCountBadge(element, otherDealsCount);
            }
        }

        element.dataset.clientName = clientName;
        element.dataset.status = status;
        if (leadId) {
            element.dataset.leadId = leadId;
        }
    }

    clear(element: HTMLElement): void {
        element.classList.forEach((cls) => {
            if (cls.startsWith('priority-')) {
                element.classList.remove(cls);
            }
        });

        element.style.removeProperty('background-color');
        element.style.removeProperty('border-radius');

        this.removeBadges(element);

        delete element.dataset.clientName;
        delete element.dataset.status;
        delete element.dataset.leadId;
    }

    clearAll(): void {
        document.querySelectorAll(`.${this.BASE_CLASS}`).forEach((el) => {
            this.clear(el as HTMLElement);
        });

        document.querySelectorAll(`.${this.BADGE_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll(`.${this.BADGE_FIXED_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll(`.${this.COUNT_BADGE_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll(`.${this.BADGES_WRAPPER_CLASS}`).forEach((b) => b.remove());
        document.querySelectorAll('.priority-kodeks-shield').forEach((s) => s.remove());
    }

    // ====BADGES===============================================

    private applyBadgeColors(badge: HTMLElement, status: ClientStatus): void {
        const config = this.statusConfig[status];
        const textColor = getAccessibleTextColor(config.color);
        const isDarkText = textColor === '#18181b';

        badge.style.setProperty('background-color', config.color, 'important');
        badge.style.setProperty('color', textColor, 'important');

        if (isDarkText) {
            badge.classList.add('priority-badge-light');
        }

        if (status === 'cold_competitor_dealer') {
            badge.style.setProperty(
                'border',
                isDarkText ? '1px dashed #18181b' : '1px dashed #ffffff',
                'important'
            );
        }
    }

    private addFixedBadgeWithCount(
        element: HTMLElement,
        status: ClientStatus,
        client: Client | null,
        count: number
    ): void {
        const config = this.statusConfig[status];
        const parent = element.parentElement;
        if (!parent) return;

        const wrapper = document.createElement('span');
        wrapper.className = this.BADGES_WRAPPER_CLASS;

        this.appendKodeksControl(wrapper, client);

        const statusBadge = document.createElement('span');
        statusBadge.className = this.BADGE_FIXED_CLASS;
        statusBadge.innerHTML = `${getIcon(config.icon, 12)} <span>${config.fullLabel}</span>`;
        this.applyBadgeColors(statusBadge, status);
        wrapper.appendChild(statusBadge);

        if (count > 0) {
            const countBadge = document.createElement('span');
            countBadge.className = this.COUNT_BADGE_CLASS;
            countBadge.textContent = `+${count}`;
            countBadge.title = `У этой компании есть ещё ${count} сделок(и) по другому продукту`;
            wrapper.appendChild(countBadge);
        }

        this.appendAiBadge(wrapper, status, client);

        element.insertAdjacentElement('afterend', wrapper);
    }

    private appendKodeksControl(container: HTMLElement, client: Client | null): void {
        const inn = client?.originalCompanyINN?.trim();
        if (!inn || !/^\d{10,12}$/.test(inn)) return;

        const group = document.createElement('span');
        group.className = 'priority-kodeks-group';

        const record: KodeksCheckResult | undefined = this.kodeksRegistry[inn];
        const portalUrl = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(inn)}`;

        const runCheck = async (triggerEl: HTMLElement, fallbackHtml: string) => {
            if (triggerEl.dataset.loading === '1') return;
            triggerEl.dataset.loading = '1';
            triggerEl.classList.add('priority-kodeks-spin');

            try {
                const res = (await chrome.runtime.sendMessage({
                    action: 'kodeksCheckInn',
                    inn
                })) as {
                    success: boolean;
                    result?: KodeksCheckResult;
                    authRequired?: boolean;
                    error?: string
                } | undefined;

                if (!res) {
                    triggerEl.innerHTML = fallbackHtml;
                    triggerEl.title = 'Нет ответа от фонового скрипта. Обновите расширение в browser://extensions';
                    return;
                }

                if (res.authRequired) {
                    triggerEl.innerHTML = fallbackHtml;
                    triggerEl.title = 'Требуется вход на search.kodeks.ru';
                    window.open(portalUrl, '_blank', 'noopener,noreferrer');
                    return;
                }

                if (!res.success) {
                    triggerEl.innerHTML = fallbackHtml;
                    triggerEl.title = `Ошибка: ${res.error || 'Не удалось проверить'}`;
                    console.warn('[Kodeks Check]', res.error);
                }
            } catch (err) {
                triggerEl.innerHTML = fallbackHtml;
                triggerEl.title = `Ошибка связи: ${(err as Error).message}`;
                console.warn('[Kodeks Check]', err);
            } finally {
                delete triggerEl.dataset.loading;
                triggerEl.classList.remove('priority-kodeks-spin');
            }
        };

        if (!record) {
            const checkBtn = document.createElement('button');
            const idleHtml = `${getIcon('search', 11)} <span>Кодекс</span>`;
            checkBtn.type = 'button';
            checkBtn.className = 'priority-kodeks-badge priority-kodeks-badge--unchecked';
            checkBtn.title = `Проверить закрепление ИНН ${inn} на search.kodeks.ru`;
            checkBtn.innerHTML = idleHtml;
            checkBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                checkBtn.innerHTML = `${getIcon('loading', 11)} <span>Проверка...</span>`;
                void runCheck(checkBtn, idleHtml);
            });
            group.appendChild(checkBtn);
            container.appendChild(group);
            return;
        }

        const badgeLink = document.createElement('a');
        badgeLink.href = portalUrl;
        badgeLink.target = '_blank';
        badgeLink.rel = 'noopener noreferrer';

        const shortTill = record.till
            ? record.till.replace(/^(\d{2}\.\d{2})\.\d{2}(\d{2})$/, '$1.$2')
            : '';

        if (record.state === 'free') {
            badgeLink.className = 'priority-kodeks-badge priority-kodeks-badge--free';
            badgeLink.innerHTML = `${getIcon('checkCircle', 11)} <span>Свободен</span>`;
        } else if (record.state === 'assigned_us') {
            badgeLink.className = 'priority-kodeks-badge priority-kodeks-badge--us';
            const tillLabel = shortTill ? ` до ${shortTill}` : '';
            const normacsTag = record.rawText.toLowerCase().includes('normacs') ? ' (Норма)' : '';
            badgeLink.innerHTML = `${getIcon('check', 11)} <span>Наш клиент${normacsTag}${tillLabel}</span>`;
        } else if (record.state === 'not_found') {
            badgeLink.className = 'priority-kodeks-badge priority-kodeks-badge--not-found';
            badgeLink.innerHTML = `${getIcon('info', 11)} <span>Не найден</span>`;
        } else if (record.state === 'stop_list') {
            badgeLink.className = 'priority-kodeks-badge priority-kodeks-badge--stop-list';
            const tillLabel = shortTill ? ` до ${shortTill}` : '';
            badgeLink.innerHTML = `${getIcon('statusPassive', 11)} <span>Стоп-лист${tillLabel}</span>`;
        } else {
            badgeLink.className = 'priority-kodeks-badge priority-kodeks-badge--other';
            const tillLabel = shortTill ? ` до ${shortTill}` : '';
            const normacsTag = record.rawText.toLowerCase().includes('normacs') ? ' (Норма)' : '';
            badgeLink.innerHTML = `${getIcon('warning', 11)} <span>Занят${normacsTag}${tillLabel}</span>`;
        }

        const checkedDate = new Date(record.checkedAt).toLocaleString('ru-RU');
        badgeLink.title = `${record.rawText}${record.partnerName ? `\nДилер: ${record.partnerName}` : ''}${record.till ? `\nДо: ${record.till}` : ''}\nПроверено: ${checkedDate}\nНажмите, чтобы открыть на портале Кодекс`;

        const refreshBtn = document.createElement('button');
        const refreshIdleHtml = getIcon('reset', 11);
        refreshBtn.type = 'button';
        refreshBtn.className = 'priority-kodeks-refresh';
        refreshBtn.title = 'Перепроверить статус в Кодексе сейчас';
        refreshBtn.innerHTML = refreshIdleHtml;
        refreshBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void runCheck(refreshBtn, refreshIdleHtml);
        });

        group.appendChild(badgeLink);
        group.appendChild(refreshBtn);
        container.appendChild(group);
    }

    private addInlineBadge(element: HTMLElement, status: ClientStatus, client: Client | null): void {
        const config = this.statusConfig[status];
        const badge = document.createElement('span');

        badge.className = this.BADGE_CLASS;
        badge.innerHTML = `${getIcon(config.icon, 12)} <span>${config.fullLabel}</span>`;
        this.applyBadgeColors(badge, status);

        element.appendChild(badge);
        this.appendInlineKodeksShield(element, client);
    }

    private appendInlineKodeksShield(element: HTMLElement, client: Client | null): void {
        const inn = client?.originalCompanyINN?.trim();
        if (!inn) return;

        const record = this.kodeksRegistry[inn];
        if (!record || record.state === 'not_found') return;

        const isTodo = this.pageType === 'todo';
        if (isTodo && !this.showKodeksInTodo) return;

        const shield = document.createElement('a');
        shield.href = `${KODEKS_CONFIG.baseUrl}/monitoring?query=${encodeURIComponent(inn)}`;
        shield.target = '_blank';
        shield.rel = 'noopener noreferrer';
        shield.addEventListener('click', (e) => e.stopPropagation());

        const leadingClass = isTodo ? ' priority-kodeks-shield--leading' : '';

        if (record.state === 'free') {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--free${leadingClass}`;
            shield.innerHTML = getIcon('checkCircle', 11);
        } else if (record.state === 'assigned_us') {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--us${leadingClass}`;
            shield.innerHTML = getIcon('check', 11);
        } else if (record.state === 'stop_list') {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--stop-list${leadingClass}`;
            shield.innerHTML = getIcon('statusPassive', 11);
        } else {
            shield.className = `priority-kodeks-shield priority-kodeks-badge--other${leadingClass}`;
            shield.innerHTML = getIcon('warning', 11);
        }

        const tillPart = record.till ? ` (до ${record.till})` : '';
        const partnerPart = record.partnerName ? ` — ${record.partnerName}` : '';
        shield.title = `Кодекс (ТЭ): ${record.rawText}${partnerPart}${tillPart}\nКлик — открыть на портале`;

        if (isTodo) {
            element.insertAdjacentElement('beforebegin', shield);
        } else {
            element.appendChild(shield);
        }
    }

    private appendAiBadge(container: HTMLElement, currentStatus: ClientStatus, client: Client | null): void {
        if (!client || !client.aiRecommendedStatus) return;
        if (client.aiRecommendedStatus === currentStatus) return;

        const aiConfig = this.statusConfig[client.aiRecommendedStatus];

        const separator = document.createElement('span');
        separator.className = 'priority-badge-ai-separator';
        separator.textContent = '➔';
        container.appendChild(separator);

        const aiBadge = document.createElement('span');
        aiBadge.className = `${this.BADGE_CLASS} priority-badge-ai`;
        aiBadge.innerHTML = `${getIcon('ai', 12)} ${getIcon(aiConfig.icon, 12)} <span>${aiConfig.label}</span>`;
        aiBadge.title = client.description || 'Рекомендация ИИ';
        this.applyBadgeColors(aiBadge, client.aiRecommendedStatus);

        container.appendChild(aiBadge);
    }

    private addInlineCountBadge(element: HTMLElement, count: number): void {
        const badge = document.createElement('span');
        badge.className = this.COUNT_BADGE_CLASS;
        badge.textContent = `+${count}`;
        badge.title = `У этой компании есть ещё ${count} сделок(и) по другому продукту`;
        element.appendChild(badge);
    }

    private removeBadges(element: HTMLElement): void {
        element.querySelector(`.${this.BADGE_CLASS}`)?.remove();
        element.querySelector(`.${this.COUNT_BADGE_CLASS}`)?.remove();
        element.querySelector('.priority-badge-ai')?.remove();
        element.querySelector('.priority-badge-ai-separator')?.remove();
        element.querySelector('.priority-kodeks-shield')?.remove();
        const prev = element.previousElementSibling;
        if (prev && prev.classList.contains('priority-kodeks-shield')) {
            prev.remove();
        }

        if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') {
            const next = element.nextElementSibling;
            if (next && next.classList.contains(this.BADGES_WRAPPER_CLASS)) {
                next.remove();
            }
        }
    }
}
