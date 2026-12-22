import type { ClientStatus, StatusConfig } from '../../shared/types';
import { GROUP_LABELS, GROUP_ORDER, STATUS_CONFIG, STATUS_ORDER } from '../../shared/statuses';
import type { CustomStatusColors } from '../../shared/status-config.service';
import {
    PALETTE_PRESETS,
    detectActivePreset,
    generateHarmoniousGroupShades,
    type PalettePreset
} from '../../shared/color-presets';
import { getAccessibleTextColor, hexToRgba } from '../../shared/utils/color-math';
import { getIcon } from '../../shared/icons';

export interface StatusProfileCallbacks {
    onDraftChange: (
        nextColors: CustomStatusColors,
        checkedStatuses: Set<string>,
        highlightOpacity: number,
        statusesEnabled: boolean
    ) => void;
}

const FORCED_STATUSES: ClientStatus[] = ['new', 'wild', 'unknown'];

const PREVIEW_COMPANIES: Partial<Record<ClientStatus, string>> = {
    new: 'ООО «ТехноПром» — Поставка nanoCAD',
    hot: 'АО «СтройПроект» — Внедрение BIM',
    warm: 'ООО «Вектор» — Продление лицензий',
    active: 'ПАО «СибИнжиниринг» — Сопровождение',
    renewal: 'ООО «Альфа-Групп» — Годовое продление',
    cold_competitor_software: 'ООО «МегаСтрой» — Переход с аналога',
    cold_competitor_dealer: 'ЗАО «ПромСнаб» — Смена поставщика',
    cold_refusal_demo: 'ООО «ГрадПроект» — После презентации',
    cold_refusal_start: 'ИП Смирнов А.В. — Первичный контакт',
    passive: 'ООО «СеверМонтаж» — На паузе',
    unclear: 'ООО «Кристалл» — Требует уточнения',
    dead: 'ООО «РемСтрой» — Нет ответа',
    not_target: 'ИП Козлов — Нецелевой запрос',
    wild: 'ООО «Новая Компания» — Вне базы',
    unknown: 'ООО «Тест» — Статус не задан'
};

function styleInteractiveBadge(
    badge: HTMLElement,
    config: StatusConfig,
    color: string,
    editable: boolean
): void {
    const textColor = getAccessibleTextColor(color);
    const isDarkText = textColor === '#18181b';

    badge.style.backgroundColor = color;
    badge.style.color = textColor;
    badge.style.border =
        config.className === 'priority-cold-dealer'
            ? isDarkText
                ? '1px dashed #18181b'
                : '1px dashed #ffffff'
            : '1px solid transparent';

    const editHint = editable
        ? `<span class="live-amo-badge__edit" aria-hidden="true">${getIcon('columns', 11)}</span>`
        : '';

    badge.innerHTML = `${getIcon(config.icon, 12)} <span>${config.label}</span>${editHint}`;
}

export function renderStatusProfile(
    container: HTMLElement,
    draftColors: CustomStatusColors,
    checkedStatuses: Set<string>,
    highlightOpacity: number,
    statusesEnabled: boolean,
    callbacks: StatusProfileCallbacks
): void {
    container.innerHTML = '';

    let currentColors: CustomStatusColors = { ...draftColors };
    const currentChecked = new Set<string>([...checkedStatuses, ...FORCED_STATUSES]);
    let currentOpacity = Math.max(0, Math.min(0.4, highlightOpacity));
    let isStatusesEnabled = statusesEnabled;

    const notifyChange = () => {
        callbacks.onDraftChange(
            { ...currentColors },
            new Set(currentChecked),
            currentOpacity,
            isStatusesEnabled
        );
    };

    const getEffectiveColor = (status: ClientStatus): string => {
        return (currentColors[status] || STATUS_CONFIG[status].color).toLowerCase();
    };

    // Верхний переключатель режима работы со статусами
    const masterCard = document.createElement('div');
    masterCard.className = 'profile-sub-card';
    masterCard.style.cssText =
        'margin-bottom: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;';
    masterCard.innerHTML = `
        <div>
            <label class="checkbox-label" style="font-weight: 600; font-size: 14px; margin: 0;">
                <input type="checkbox" id="statusesEnabledToggle" ${isStatusesEnabled ? 'checked' : ''}>
                <span>Использовать статусы и цветную подсветку сделок</span>
            </label>
            <div class="settings-card-hint" style="margin-top: 4px; margin-left: 24px;">
                Если отключить, в amoCRM скроются заливка строк, бейджи статусов и меню при наведении — останутся только маркеры Кодекса, счётчик связанных сделок (+N), виджеты реестров (СРО, ФСА), ИИ-анализ и расшифровка звонков.
            </div>
        </div>
    `;
    container.appendChild(masterCard);

    const profileBody = document.createElement('div');
    profileBody.style.transition = 'opacity 0.2s ease';
    if (!isStatusesEnabled) {
        profileBody.style.opacity = '0.45';
        profileBody.style.pointerEvents = 'none';
    }
    container.appendChild(profileBody);

    const masterCheckbox = masterCard.querySelector<HTMLInputElement>('#statusesEnabledToggle');
    masterCheckbox?.addEventListener('change', () => {
        isStatusesEnabled = masterCheckbox.checked;
        profileBody.style.opacity = isStatusesEnabled ? '1' : '0.45';
        profileBody.style.pointerEvents = isStatusesEnabled ? 'auto' : 'none';
        notifyChange();
    });
    // Контейнер превью всех строк
    const rowsPreviewGrid = document.createElement('div');
    rowsPreviewGrid.className = 'amo-rows-preview-grid';

    const updateAllRowsPreview = () => {
        rowsPreviewGrid.innerHTML = '';
        const allOrdered: ClientStatus[] = [...STATUS_ORDER, 'wild', 'unknown'];
        const visibleStatuses = allOrdered.filter((st) => currentChecked.has(st));

        visibleStatuses.forEach((st) => {
            const cfg = STATUS_CONFIG[st];
            const color = getEffectiveColor(st);
            const alpha =
                st === 'unclear'
                    ? Math.min(0.6, currentOpacity * 2.2)
                    : st === 'wild'
                        ? Math.min(0.6, currentOpacity * 1.3)
                        : currentOpacity;

            const rowEl = document.createElement('div');
            rowEl.className = 'amo-row-preview';
            rowEl.style.backgroundColor =
                currentOpacity > 0 ? hexToRgba(color, alpha) : 'transparent';

            const titleSpan = document.createElement('span');
            titleSpan.className = 'amo-row-preview__title';
            titleSpan.textContent = PREVIEW_COMPANIES[st] || `ООО «Клиент» — ${cfg.label}`;

            const badgeEl = document.createElement('span');
            badgeEl.className = 'live-amo-badge';
            styleInteractiveBadge(badgeEl, cfg, color, false);

            rowEl.appendChild(titleSpan);
            rowEl.appendChild(badgeEl);
            rowsPreviewGrid.appendChild(rowEl);
        });
    };

    // ==== 1. ВЕРХНИЙ БЛОК: ГРУППЫ СТАТУСОВ ====
    const groupsList = document.createElement('div');
    groupsList.className = 'profile-groups-list';

    const renderGroupBlock = (
        groupTitle: string,
        statuses: ClientStatus[],
        allowGroupColoring: boolean
    ) => {
        const groupCard = document.createElement('div');
        groupCard.className = 'profile-group-card';

        const groupHeader = document.createElement('div');
        groupHeader.className = 'profile-group-header';

        const titleEl = document.createElement('span');
        titleEl.className = 'profile-group-title';
        titleEl.textContent = groupTitle;
        groupHeader.appendChild(titleEl);

        if (allowGroupColoring && statuses.length > 1) {
            const toolsWrapper = document.createElement('div');
            toolsWrapper.className = 'profile-group-tools-wrapper';

            const drawer = document.createElement('div');
            drawer.className = 'profile-group-drawer is-hidden';

            const groupColorInput = document.createElement('input');
            groupColorInput.type = 'color';
            groupColorInput.className = 'profile-group-color-dot';
            groupColorInput.value = getEffectiveColor(statuses[0]);
            groupColorInput.title = 'Базовый цвет группы';

            const applySameBtn = document.createElement('button');
            applySameBtn.type = 'button';
            applySameBtn.className = 'group-action-pill';
            applySameBtn.textContent = 'Один цвет';
            applySameBtn.title = 'Покрасить все статусы группы в выбранный цвет';
            applySameBtn.addEventListener('click', () => {
                const chosen = groupColorInput.value.toLowerCase();
                statuses.forEach((st) => {
                    const def = STATUS_CONFIG[st].color.toLowerCase();
                    if (chosen === def) {
                        delete currentColors[st];
                    } else {
                        currentColors[st] = chosen;
                    }
                });
                notifyChange();
                renderStatusProfile(
                    container,
                    currentColors,
                    currentChecked,
                    currentOpacity,
                    isStatusesEnabled,
                    callbacks
                );
            });

            const harmonizeBtn = document.createElement('button');
            harmonizeBtn.type = 'button';
            harmonizeBtn.className = 'group-action-pill';
            harmonizeBtn.innerHTML = `${getIcon('statusNew', 11)} Оттенки`;
            harmonizeBtn.title = 'Сгенерировать гармоничные оттенки от базового цвета';
            harmonizeBtn.addEventListener('click', () => {
                const shades = generateHarmoniousGroupShades(groupColorInput.value, statuses);
                statuses.forEach((st) => {
                    const shade = shades[st];
                    const def = STATUS_CONFIG[st].color.toLowerCase();
                    if (shade === def) {
                        delete currentColors[st];
                    } else {
                        currentColors[st] = shade;
                    }
                });
                notifyChange();
                renderStatusProfile(
                    container,
                    currentColors,
                    currentChecked,
                    currentOpacity,
                    isStatusesEnabled,
                    callbacks
                );
            });

            drawer.appendChild(groupColorInput);
            drawer.appendChild(applySameBtn);
            drawer.appendChild(harmonizeBtn);

            const toggleToolsBtn = document.createElement('button');
            toggleToolsBtn.type = 'button';
            toggleToolsBtn.className = 'group-tools-toggle-btn';
            toggleToolsBtn.title = 'Настроить цвет всей группы';
            toggleToolsBtn.innerHTML = `${getIcon('columns', 12)} <span>Цвет группы</span>`;

            toggleToolsBtn.addEventListener('click', () => {
                const isOpen = !drawer.classList.contains('is-hidden');
                drawer.classList.toggle('is-hidden', isOpen);
                toggleToolsBtn.classList.toggle('is-active', !isOpen);
            });

            toolsWrapper.appendChild(drawer);
            toolsWrapper.appendChild(toggleToolsBtn);
            groupHeader.appendChild(toolsWrapper);
        }

        groupCard.appendChild(groupHeader);
        const grid = document.createElement('div');
        grid.className = 'profile-statuses-grid';

        statuses.forEach((status) => {
            const baseConfig = STATUS_CONFIG[status];
            const defaultColor = baseConfig.color.toLowerCase();
            const currentColor = getEffectiveColor(status);
            const isModified = currentColor !== defaultColor;
            const isForced = FORCED_STATUSES.includes(status);

            const row = document.createElement('div');
            row.className = `profile-status-row${!currentChecked.has(status) && !isForced ? ' is-disabled' : ''}`;

            const left = document.createElement('div');
            left.className = 'profile-status-left';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.value = status;
            checkbox.checked = isForced ? true : currentChecked.has(status);
            checkbox.disabled = isForced;
            checkbox.title = isForced
                ? 'Системный статус (всегда активен)'
                : 'Показывать статус в amoCRM';

            const hiddenColorInput = document.createElement('input');
            hiddenColorInput.type = 'color';
            hiddenColorInput.className = 'visually-hidden-color-input';
            hiddenColorInput.value = currentColor;
            hiddenColorInput.tabIndex = -1;

            const badgeBtn = document.createElement('button');
            badgeBtn.type = 'button';
            badgeBtn.className = 'live-amo-badge live-amo-badge--interactive';
            badgeBtn.title = `Нажмите, чтобы изменить цвет статуса «${baseConfig.label}»`;
            styleInteractiveBadge(badgeBtn, baseConfig, currentColor, true);

            badgeBtn.addEventListener('click', () => {
                hiddenColorInput.click();
            });

            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    currentChecked.add(status);
                    row.classList.remove('is-disabled');
                } else {
                    currentChecked.delete(status);
                    row.classList.add('is-disabled');
                }
                updateAllRowsPreview();
                notifyChange();
            });

            left.appendChild(checkbox);
            left.appendChild(badgeBtn);
            left.appendChild(hiddenColorInput);

            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = `profile-status-reset-btn${isModified ? '' : ' is-invisible'}`;
            resetBtn.title = 'Вернуть стандартный цвет';
            resetBtn.innerHTML = getIcon('reset', 13);

            const syncRowPreview = (hex: string) => {
                const normalized = hex.toLowerCase();
                styleInteractiveBadge(badgeBtn, baseConfig, normalized, true);

                if (normalized === defaultColor) {
                    delete currentColors[status];
                    resetBtn.classList.add('is-invisible');
                } else {
                    currentColors[status] = normalized;
                    resetBtn.classList.remove('is-invisible');
                }

                updateAllRowsPreview();

                const activeId = detectActivePreset(currentColors);
                presetsGrid.querySelectorAll('.preset-btn').forEach((btnEl, idx) => {
                    btnEl.classList.toggle('is-active', PALETTE_PRESETS[idx]?.id === activeId);
                });

                notifyChange();
            };

            hiddenColorInput.addEventListener('input', () => {
                syncRowPreview(hiddenColorInput.value);
            });

            resetBtn.addEventListener('click', () => {
                hiddenColorInput.value = defaultColor;
                syncRowPreview(defaultColor);
            });

            row.appendChild(left);
            row.appendChild(resetBtn);
            grid.appendChild(row);
        });

        groupCard.appendChild(grid);
        groupsList.appendChild(groupCard);
    };

    GROUP_ORDER.forEach((group) => {
        const groupStatuses = STATUS_ORDER.filter((s) => STATUS_CONFIG[s].group === group);
        if (groupStatuses.length > 0) {
            renderGroupBlock(GROUP_LABELS[group], groupStatuses, true);
        }
    });

    renderGroupBlock('Специальные (системные)', ['wild', 'unknown'], false);
    profileBody.appendChild(groupsList);

    // ==== 2. НИЖНИЙ БЛОК: ГОТОВЫЕ ПАЛИТРЫ + ПРЕВЬЮ ВСЕХ СТРОК ====
    const bottomSection = document.createElement('div');
    bottomSection.className = 'profile-bottom-stack';

    const presetsSection = document.createElement('div');
    presetsSection.className = 'profile-sub-card';

    const presetsTitle = document.createElement('div');
    presetsTitle.className = 'profile-sub-card__title';
    presetsTitle.textContent = 'Готовые палитры';
    presetsSection.appendChild(presetsTitle);

    const presetsGrid = document.createElement('div');
    presetsGrid.className = 'palette-presets-grid';

    const activePresetId = detectActivePreset(currentColors);

    PALETTE_PRESETS.forEach((preset: PalettePreset) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `preset-btn${activePresetId === preset.id ? ' is-active' : ''}`;
        btn.title = preset.description;

        const dotsHtml = (['new', 'hot', 'warm', 'active', 'cold_competitor_software'] as ClientStatus[])
            .map((st) => {
                const c = preset.colors[st] || STATUS_CONFIG[st].color;
                return `<span class="preset-btn__dot" style="background:${c};"></span>`;
            })
            .join('');

        btn.innerHTML = `
            <span class="preset-btn__label">${preset.label}</span>
            <span class="preset-btn__dots">${dotsHtml}</span>
        `;

        btn.addEventListener('click', () => {
            currentColors = { ...preset.colors };
            notifyChange();
            renderStatusProfile(
                container,
                currentColors,
                currentChecked,
                currentOpacity,
                isStatusesEnabled,
                callbacks
            );
        });

        presetsGrid.appendChild(btn);
    });

    presetsSection.appendChild(presetsGrid);
    bottomSection.appendChild(presetsSection);

    const opacityBox = document.createElement('div');
    opacityBox.className = 'profile-sub-card';

    const opacityHeader = document.createElement('div');
    opacityHeader.className = 'opacity-preview-header';

    const percentValue = Math.round(currentOpacity * 100);
    opacityHeader.innerHTML = `
        <label for="highlightOpacityRange" class="profile-sub-card__title" style="margin:0;">
            Заливка строк в amoCRM: <strong id="highlightOpacityValue">${percentValue}%</strong>
        </label>
        <span class="opacity-preview-hint">Предпросмотр всех активных статусов</span>
    `;
    opacityBox.appendChild(opacityHeader);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.id = 'highlightOpacityRange';
    slider.className = 'opacity-range-slider';
    slider.min = '0';
    slider.max = '40';
    slider.step = '1';
    slider.value = String(percentValue);
    opacityBox.appendChild(slider);

    slider.addEventListener('input', () => {
        const pct = Number(slider.value);
        currentOpacity = pct / 100;
        const valEl = opacityHeader.querySelector('#highlightOpacityValue');
        if (valEl) valEl.textContent = `${pct}%`;
        updateAllRowsPreview();
        notifyChange();
    });

    updateAllRowsPreview();
    opacityBox.appendChild(rowsPreviewGrid);
    bottomSection.appendChild(opacityBox);

    profileBody.appendChild(bottomSection);
}
