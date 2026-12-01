import type { Client, ClientStatus, StatusConfig } from '../shared/types';
import { DealAnalysisService } from '../shared/ai/deal-analysis.service';
import { StorageService } from '../shared/storage';
import { STATUS_CONFIG } from '../shared/statuses';
import {
    STORAGE_KEYS,
    AI_PANEL_DEFAULT_WIDTH,
    AI_PANEL_MIN_WIDTH,
    AI_PANEL_MAX_WIDTH
} from '../shared/constants';
import { getIcon } from '../shared/icons';

export class AiPanel {
    private aiService = new DealAnalysisService();
    private storage = new StorageService();
    private container: HTMLElement | null = null;
    private isOpen = false;
    private currentLeadId: string | null = null;
    private currentClient: Client | null = null;
    private readonly onStatusApplied?: () => void;
    private statusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG;

    constructor(onStatusApplied?: () => void) {
        this.onStatusApplied = onStatusApplied;
    }

    public setLeadId(leadId: string | null): void {
        if (this.currentLeadId === leadId && this.container) return;

        this.currentLeadId = leadId;
        if (!leadId) {
            this.destroy();
            return;
        }

        if (!this.container) {
            void this.renderPanel();
        } else {
            void this.loadDealData();
        }
    }

    public setStatusConfig(config: Record<ClientStatus, StatusConfig>): void {
        this.statusConfig = config;
        if (this.currentClient && this.currentClient.aiLastAnalyzedAt) {
            this.renderResult(this.currentClient);
        }
    }

    public destroy(): void {
        this.container?.remove();
        this.container = null;
        this.currentLeadId = null;
        this.currentClient = null;
        this.isOpen = false;
    }

    private async getSavedWidth(): Promise<number> {
        const res = await chrome.storage.local.get(STORAGE_KEYS.aiPanelWidth);
        const saved = Number(res[STORAGE_KEYS.aiPanelWidth]);
        if (saved >= AI_PANEL_MIN_WIDTH && saved <= AI_PANEL_MAX_WIDTH) {
            return saved;
        }
        return AI_PANEL_DEFAULT_WIDTH;
    }

    private async saveWidth(width: number): Promise<void> {
        await chrome.storage.local.set({ [STORAGE_KEYS.aiPanelWidth]: Math.round(width) });
    }

    private async renderPanel(): Promise<void> {
        if (this.container) return;

        const savedWidth = await this.getSavedWidth();
        if (!this.currentLeadId || this.container) return;

        const container = document.createElement('div');
        container.className = 'amo-ai-panel';
        container.style.width = `${savedWidth}px`;
        container.innerHTML = `
            <div class="amo-ai-panel__resizer" title="Потяните, чтобы изменить ширину"></div>
            <div class="amo-ai-panel__body">
                <div class="amo-ai-panel__header">
                    <span>${getIcon('ai', 16)} ИИ-Анализ сделки</span>
                    <button class="amo-ai-panel__close" title="Скрыть">✕</button>
                </div>
                <div class="amo-ai-panel__content">
                    <div class="ai-loading">Загрузка данных...</div>
                </div>
            </div>
        `;

        document.body.appendChild(container);
        this.container = container;

        const closeBtn = container.querySelector('.amo-ai-panel__close');
        const resizer = container.querySelector('.amo-ai-panel__resizer') as HTMLElement | null;

        closeBtn?.addEventListener('click', () => this.close());
        if (resizer) {
            resizer.addEventListener('pointerdown', (e) => this.startResize(e, container, resizer));
        }

        if (this.isOpen) {
            requestAnimationFrame(() => container.classList.add('open'));
        }

        await this.loadDealData();
    }

    private startResize(e: PointerEvent, container: HTMLElement, handle: HTMLElement): void {
        e.preventDefault();

        const startX = e.clientX;
        const startWidth = container.getBoundingClientRect().width;
        let isResizing = true;

        // Отключаем transition во время перетаскивания, чтобы панель не «плавала» с задержкой
        const prevTransition = container.style.transition;
        container.style.transition = 'none';
        handle.classList.add('is-resizing');
        handle.setPointerCapture(e.pointerId);

        const onResize = (ev: PointerEvent) => {
            if (!isResizing) return;

            const deltaX = startX - ev.clientX;
            const newWidth = Math.max(
                AI_PANEL_MIN_WIDTH,
                Math.min(startWidth + deltaX, AI_PANEL_MAX_WIDTH)
            );
            container.style.width = `${newWidth}px`;
        };

        const stopResize = () => {
            if (!isResizing) return;
            isResizing = false;

            container.style.transition = prevTransition;
            handle.classList.remove('is-resizing');

            try {
                handle.releasePointerCapture(e.pointerId);
            } catch {
                // ignore
            }

            document.removeEventListener('pointermove', onResize);
            document.removeEventListener('pointerup', stopResize);
            document.removeEventListener('pointercancel', stopResize);

            const finalWidth = container.getBoundingClientRect().width;
            void this.saveWidth(finalWidth);
        };

        document.addEventListener('pointermove', onResize);
        document.addEventListener('pointerup', stopResize);
        document.addEventListener('pointercancel', stopResize);
    }

    private open(): void {
        this.isOpen = true;
        if (!this.container) {
            void this.renderPanel();
            return;
        }
        this.container.classList.add('open');
        void this.loadDealData();
    }

    private close(): void {
        this.isOpen = false;
        this.container?.classList.remove('open');
    }

    private async loadDealData(): Promise<void> {
        if (!this.currentLeadId || !this.container) return;

        const content = this.container.querySelector('.amo-ai-panel__content') as HTMLElement;
        if (!content) return;

        this.currentClient = await this.storage.getClientByLeadId(this.currentLeadId);

        if (this.currentClient && this.currentClient.aiLastAnalyzedAt) {
            this.renderResult(this.currentClient);
        } else {
            this.renderEmpty(content);
        }
    }

    private renderEmpty(content: HTMLElement): void {
        content.innerHTML = `
            <div class="ai-empty-state">
                <p>Для этой сделки еще не проводился ИИ-анализ.</p>
                <div style="display: flex; flex-direction: column; gap: 8px; width: 100%;">
                    <button class="btn ai-analyze-btn" style="background: #e91e63; color: #fff; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer;">
                        Запросить ИИ-анализ
                    </button>
                    <button class="btn ai-inspect-btn" style="background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px;">
                        🔍 Посмотреть данные для ИИ
                    </button>
                </div>
            </div>
        `;
        content.querySelector('.ai-analyze-btn')?.addEventListener('click', () => void this.requestAnalysis());
        content.querySelector('.ai-inspect-btn')?.addEventListener('click', () => void this.renderInspector(content));
    }

    private renderResult(client: Client): void {
        if (!this.container) return;
        const content = this.container.querySelector('.amo-ai-panel__content') as HTMLElement;
        if (!content) return;

        const recStatus = client.aiRecommendedStatus;
        const statusCfg: StatusConfig | null = recStatus ? this.statusConfig[recStatus] : null;
        const score = client.aiScore ?? 0;

        let scoreColor = '#f44336';
        if (score >= 70) scoreColor = '#4caf50';
        else if (score >= 40) scoreColor = '#ff9800';

        content.innerHTML = `
            <div class="ai-result">
                <div class="ai-score-row">
                    <span>Оценка ИИ:</span>
                    <strong style="color: ${scoreColor}; font-size: 16px;">${score} / 100</strong>
                </div>
                ${statusCfg ? `
                    <div class="ai-rec-row">
                        <span>Рекомендация:</span>
                        <span class="ai-rec-badge" style="background: ${statusCfg.color}; color: #fff; padding: 2px 8px; border-radius: 10px; font-size: 11px;">
                            ${getIcon(statusCfg.icon, 12)} ${statusCfg.label}
                        </span>
                    </div>
                ` : ''}
                <div class="ai-desc-box">
                    ${this.escapeHtml(client.description || 'Описание отсутствует.')}
                </div>
                ${statusCfg && client.status !== recStatus ? `
                    <button class="btn ai-apply-btn" style="margin-top: 10px; width: 100%; background: #4caf50; color: #fff; border: none; padding: 6px; border-radius: 4px; cursor: pointer;">
                        Применить статус «${statusCfg.label}»
                    </button>
                ` : ''}
                <div style="display: flex; gap: 8px; margin-top: 10px;">
                    <button class="btn ai-reanalyze-btn" style="flex: 1; background: #e91e63; color: #fff; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 12px;">
                        Обновить анализ
                    </button>
                    <button class="btn ai-inspect-btn" style="background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-size: 12px;" title="Показать отправляемые данные">
                        🔍 Данные
                    </button>
                </div>
                <div style="margin-top: 6px; font-size: 11px; color: #94a3b8;">
                    Обновлено: ${new Date(client.aiLastAnalyzedAt!).toLocaleString('ru-RU')}
                </div>
            </div>
        `;
        content.querySelector('.ai-apply-btn')?.addEventListener('click', async () => {
            if (recStatus && this.currentLeadId) {
                await this.applyRecommendedStatus(recStatus);
            }
        });
        content.querySelector('.ai-reanalyze-btn')?.addEventListener('click', () => void this.requestAnalysis());
        content.querySelector('.ai-inspect-btn')?.addEventListener('click', () => void this.renderInspector(content));
    }

    private async requestAnalysis(): Promise<void> {
        if (!this.currentLeadId || !this.container) return;
        const content = this.container.querySelector('.amo-ai-panel__content') as HTMLElement;
        if (!content) return;

        content.innerHTML = `<div class="ai-loading">⏳ Собираем историю сделки и анализируем...</div>`;

        const response = await this.aiService.analyze({
            leadId: this.currentLeadId,
            domain: location.hostname
        });

        if (response.success && response.data) {
            const updatedCount = await this.storage.updateAiFields([{
                leadId: this.currentLeadId,
                description: response.data.description,
                aiRecommendedStatus: response.data.aiRecommendedStatus,
                aiScore: response.data.aiScore,
                aiLastAnalyzedAt: response.data.aiLastAnalyzedAt
            }]);

            if (updatedCount > 0) {
                this.currentClient = await this.storage.getClientByLeadId(this.currentLeadId);
                if (this.currentClient) {
                    this.renderResult(this.currentClient);
                }
            } else {
                this.renderResult({
                    id: '',
                    name: '',
                    status: 'wild',
                    leadId: this.currentLeadId,
                    leadUrl: `https://${location.hostname}/leads/detail/${this.currentLeadId}`,
                    parserCompanyName: null,
                    originalCompanyName: null,
                    originalCompanyINN: null,
                    companyUrl: null,
                    directionAndFunnel: null,
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    description: response.data.description,
                    aiRecommendedStatus: response.data.aiRecommendedStatus,
                    aiScore: response.data.aiScore,
                    aiLastAnalyzedAt: response.data.aiLastAnalyzedAt
                });
            }
        } else {
            content.innerHTML = `
                <div style="color: #d32f2f; margin-bottom: 12px; font-size: 12px;">Ошибка: ${this.escapeHtml(response.error || 'Неизвестная ошибка')}</div>
                <button class="btn ai-retry-btn" style="background: #e91e63; color: #fff; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px;">
                    Повторить
                </button>
                <button class="btn ai-inspect-btn" style="background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-left: 8px;">
                    🔍 Данные
                </button>
            `;
            content.querySelector('.ai-retry-btn')?.addEventListener('click', () => void this.requestAnalysis());
            content.querySelector('.ai-inspect-btn')?.addEventListener('click', () => void this.renderInspector(content));
        }
    }

    private async renderInspector(container: HTMLElement): Promise<void> {
        if (!this.currentLeadId) return;

        let inspectorBox = container.querySelector('.ai-inspector-box') as HTMLElement | null;
        if (!inspectorBox) {
            inspectorBox = document.createElement('div');
            inspectorBox.className = 'ai-inspector-box';
            inspectorBox.style.cssText = 'margin-top: 12px; border-top: 1px solid #e2e8f0; padding-top: 10px;';
            container.appendChild(inspectorBox);
        }

        inspectorBox.innerHTML = `<div style="font-size: 12px; color: #64748b;">⏳ Собираем данные из amoCRM...</div>`;

        try {
            const { context, prompts } = await this.aiService.previewPrompts(this.currentLeadId);

            console.group(`🔍 [AI Inspector] Данные по сделке #${this.currentLeadId}`);
            console.log('Сырой контекст (Context):', context);
            console.log('System Prompt:', prompts.systemPrompt);
            console.log('User Prompt (данные сделки):', prompts.userPrompt);
            console.groupEnd();

            inspectorBox.innerHTML = `
                <details open style="font-size: 12px;">
                    <summary style="cursor: pointer; font-weight: 600; color: #334155; margin-bottom: 6px;">
                        📤 Данные для ИИ (также в консоли F12)
                    </summary>
                    <div style="margin-bottom: 4px; font-weight: 600; color: #475569;">User Prompt (карточка + лента):</div>
                    <pre style="white-space: pre-wrap; word-break: break-word; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; max-height: 260px; overflow-y: auto; font-size: 11px; line-height: 1.4; color: #1e293b;">${this.escapeHtml(prompts.userPrompt)}</pre>
                    <details style="margin-top: 6px;">
                        <summary style="cursor: pointer; color: #64748b;">Показать System Prompt</summary>
                        <pre style="white-space: pre-wrap; word-break: break-word; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; max-height: 200px; overflow-y: auto; font-size: 11px; line-height: 1.4; color: #1e293b; margin-top: 4px;">${this.escapeHtml(prompts.systemPrompt)}</pre>
                    </details>
                </details>
            `;
        } catch (e) {
            inspectorBox.innerHTML = `<div style="color: #d32f2f; font-size: 12px;">Ошибка сбора: ${this.escapeHtml((e as Error).message)}</div>`;
        }
    }

    private escapeHtml(str: string): string {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    private async applyRecommendedStatus(status: ClientStatus): Promise<void> {
        if (!this.currentLeadId) return;
        const client = await this.storage.getClientByLeadId(this.currentLeadId);
        if (client) {
            client.status = status;
            await this.storage.saveClient(client);
            this.currentClient = client;
            this.renderResult(client);
            this.onStatusApplied?.();
        }
    }

    public openFromHandle(): void {
        if (!this.currentLeadId) return;
        this.open();
    }
}