import type { Client, ClientStatus, StatusConfig, TableColumn, TableSettings } from '../../shared/types';
import { STATUS_CONFIG, STATUS_ORDER } from '../../shared/statuses';
import { STORAGE_KEYS } from '../../shared/constants';
import { StorageService } from '../../shared/storage';
import { SettingsService } from '../../shared/settings';
import { mergeStatusConfig, StatusConfigService } from '../../shared/status-config.service';
import { getIcon, getStatusBadge, getStatusIconBox } from '../../shared/icons';
import { exportToExcel } from '../../shared/utils/excel-export';

const storage = new StorageService();
const settingsService = new SettingsService();
const statusConfigService = new StatusConfigService();

let globalOutsideClickHandler: ((e: MouseEvent) => void) | null = null;
let globalStorageListener: ((changes: Record<string, chrome.storage.StorageChange>, namespace: string) => void) | null = null;
let externalFilterSetter: ((funnel: string, status: string) => void) | null = null;

export function applyTableFilters(funnel: string, status: string): void {
    externalFilterSetter?.(funnel, status);
}

// ====КОНФИГУРАЦИЯ КОЛОНОК===================================

function createColumns(getStatusConfig: () => Record<ClientStatus, StatusConfig>): TableColumn[] {
    return [
        // Основные
        { key: 'name', label: 'Название', visible: true, sortable: true },
        {
            key: 'status',
            label: 'Статус',
            visible: true,
            sortable: true,
            formatter: (c) => {
                const cfg = getStatusConfig()[c.status];
                return cfg ? getStatusBadge(cfg, { iconSize: 13, fontSize: 12 }) : c.status;
            }
        },
        { key: 'directionAndFunnel', label: 'Воронка', visible: true, sortable: true },

        // Компания
        { key: 'originalCompanyName', label: 'Название компании', visible: true, sortable: true },
        { key: 'parserCompanyName', label: 'Компания (парс.)', visible: false, sortable: true },
        { key: 'originalCompanyINN', label: 'ИНН', visible: true, sortable: true },

        // ИИ-анализ
        {
            key: 'aiScore',
            label: 'Оценка ИИ',
            visible: false,
            sortable: true,
            formatter: (c) => (c.aiScore != null ? String(c.aiScore) : '')
        },
        {
            key: 'aiRecommendedStatus',
            label: 'Рекоменд. статус',
            visible: false,
            sortable: true,
            formatter: (c) => {
                if (!c.aiRecommendedStatus) return '';
                const cfg = getStatusConfig()[c.aiRecommendedStatus];
                return cfg ? getStatusBadge(cfg, { iconSize: 13, fontSize: 12 }) : c.aiRecommendedStatus;
            }
        },
        { key: 'description', label: 'Описание (ИИ)', visible: false, sortable: false },

        // Служебные
        { key: 'leadId', label: 'leadId', visible: false, sortable: true },
        {
            key: 'createdAt',
            label: 'Создана',
            visible: false,
            sortable: true,
            formatter: (c) => new Date(c.createdAt).toLocaleDateString('ru-RU')
        },
        {
            key: 'updatedAt',
            label: 'Обновлена',
            visible: false,
            sortable: true,
            formatter: (c) => new Date(c.updatedAt).toLocaleDateString('ru-RU')
        }
    ];
}

let activeColumns: TableColumn[] = createColumns(() => STATUS_CONFIG);

function resolveEntityUrl(baseUrl: string, rawPath: string): string {
    if (rawPath.startsWith('http')) return rawPath;
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const cleanPath = rawPath.replace(/^\/+/, '');
    return cleanBase ? `${cleanBase}/${cleanPath}` : `/${cleanPath}`;
}

// ====RENDER=================================================

export function renderTable(
    container: HTMLElement,
    initialStatusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG
): void {
    container.innerHTML = '';

    let currentStatusConfig: Record<ClientStatus, StatusConfig> = initialStatusConfig;
    const savedVisibility = new Map(activeColumns.map((c) => [c.key as string, c.visible]));
    activeColumns = createColumns(() => currentStatusConfig);
    activeColumns.forEach((c) => {
        const vis = savedVisibility.get(c.key as string);
        if (vis !== undefined) c.visible = vis;
    });

    let baseUrl = '';
    let selectedStatus = '';
    let selectedFunnel = '';
    let showInactive = false;

    let allClients: Client[] = [];
    let filteredClients: Client[] = [];
    let sortKey: keyof Client | null = null;
    let sortAsc = true;

    // 1. Панель управления (Поиск, Статус, Воронка, Кнопка колонок, Экспорт)
    const controls = document.createElement('div');
    controls.className = 'table-controls';

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Поиск по всем полям...';
    searchInput.className = 'table-search';

    // Кастомный фильтр статусов на базе Lucide
    const statusFilterWrapper = document.createElement('div');
    statusFilterWrapper.className = 'table-status-filter';

    const statusTrigger = document.createElement('button');
    statusTrigger.type = 'button';
    statusTrigger.className = 'table-status-filter__trigger';
    statusTrigger.innerHTML = `
        <span class="table-status-filter__label">Все статусы</span>
        <span class="table-status-filter__arrow">${getIcon('chevronDown', 14)}</span>
    `;

    const statusMenu = document.createElement('div');
    statusMenu.className = 'table-status-filter__menu';

    const updateTriggerLabel = () => {
        const labelEl = statusTrigger.querySelector('.table-status-filter__label');
        if (!labelEl) return;
        if (!selectedStatus) {
            labelEl.textContent = 'Все статусы';
            return;
        }
        const cfg = currentStatusConfig[selectedStatus as ClientStatus];
        if (cfg) {
            labelEl.innerHTML = `${getStatusIconBox(cfg, 18, 11)} <span>${cfg.label}</span>`;
        }
    };

    const buildFilterOptions = () => {
        statusMenu.innerHTML = '';

        const allOption = document.createElement('button');
        allOption.type = 'button';
        allOption.className = `table-status-filter__option ${selectedStatus === '' ? 'is-selected' : ''}`;
        allOption.textContent = 'Все статусы';
        allOption.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedStatus = '';
            updateTriggerLabel();
            statusFilterWrapper.classList.remove('is-open');
            buildFilterOptions();
            updateTable();
        });
        statusMenu.appendChild(allOption);

        STATUS_ORDER.forEach((key) => {
            const cfg = currentStatusConfig[key];
            if (!cfg) return;

            const option = document.createElement('button');
            option.type = 'button';
            option.className = `table-status-filter__option ${selectedStatus === key ? 'is-selected' : ''}`;
            option.innerHTML = `${getStatusIconBox(cfg, 20, 12)} <span>${cfg.label}</span>`;
            option.addEventListener('click', (e) => {
                e.stopPropagation();
                selectedStatus = key;
                updateTriggerLabel();
                statusFilterWrapper.classList.remove('is-open');
                buildFilterOptions();
                updateTable();
            });
            statusMenu.appendChild(option);
        });
    };

    buildFilterOptions();

    statusTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        columnsDropdown.style.display = 'none';
        statusFilterWrapper.classList.toggle('is-open');
    });

    statusFilterWrapper.appendChild(statusTrigger);
    statusFilterWrapper.appendChild(statusMenu);

    // Фильтр по воронкам (формируется автоматически из сделок до символа ":")
    const funnelSelect = document.createElement('select');
    funnelSelect.className = 'table-filter';
    funnelSelect.innerHTML = '<option value="">Все воронки</option>';
    funnelSelect.addEventListener('change', () => {
        selectedFunnel = funnelSelect.value;
        updateTable();
    });

    const rebuildFunnelOptions = () => {
        const uniqueFunnels = Array.from(
            new Set(
                allClients
                    .map((c) => (c.directionAndFunnel || '').split(':')[0].trim())
                    .filter(Boolean)
            )
        ).sort((a, b) => a.localeCompare(b, 'ru'));

        funnelSelect.innerHTML =
            '<option value="">Все воронки</option>' +
            uniqueFunnels.map((f) => `<option value="${escapeHtmlAttr(f)}">${escapeHtmlAttr(f)}</option>`).join('');
        funnelSelect.value = selectedFunnel;
    };
    // Кнопка "Настройка колонок" и выпадающее меню
    const columnsBtn = document.createElement('button');
    columnsBtn.className = 'table-columns-btn';
    columnsBtn.style.display = 'inline-flex';
    columnsBtn.style.alignItems = 'center';
    columnsBtn.style.gap = '6px';
    columnsBtn.innerHTML = `${getIcon('settings', 14)} Колонки`;

    const columnsDropdown = document.createElement('div');
    columnsDropdown.className = 'table-columns-dropdown';
    columnsDropdown.style.display = 'none';

    const groups = [
        { title: 'Основные', keys: ['name', 'status', 'directionAndFunnel'] },
        { title: 'Компания', keys: ['originalCompanyName', 'parserCompanyName', 'originalCompanyINN'] },
        { title: 'ИИ-анализ', keys: ['aiScore', 'aiRecommendedStatus', 'description'] },
        { title: 'Служебные', keys: ['leadId', 'createdAt', 'updatedAt'] }
    ];

    groups.forEach((group) => {
        const groupDiv = document.createElement('div');
        groupDiv.className = 'table-columns-group';

        const title = document.createElement('div');
        title.className = 'table-columns-group-title';
        title.textContent = group.title;
        groupDiv.appendChild(title);

        group.keys.forEach((key) => {
            const col = activeColumns.find((c) => c.key === key);
            if (!col) return;

            const label = document.createElement('label');
            label.className = 'table-column-toggle';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = col.visible;
            checkbox.dataset.key = col.key;

            checkbox.addEventListener('change', () => {
                col.visible = checkbox.checked;
                void saveTableSettings();
                updateTable();
            });

            label.appendChild(checkbox);
            label.appendChild(document.createTextNode(` ${col.label}`));
            groupDiv.appendChild(label);
        });

        columnsDropdown.appendChild(groupDiv);
    });

    // Кнопка "Экспорт в Excel"
    const exportBtn = document.createElement('button');
    exportBtn.className = 'table-columns-btn';
    exportBtn.style.display = 'inline-flex';
    exportBtn.style.alignItems = 'center';
    exportBtn.style.gap = '6px';
    exportBtn.innerHTML = `${getIcon('download', 14)} Экспорт в Excel`;

    columnsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        statusFilterWrapper.classList.remove('is-open');
        columnsDropdown.style.display = columnsDropdown.style.display === 'none' ? 'block' : 'none';
    });

    if (globalOutsideClickHandler) {
        document.removeEventListener('click', globalOutsideClickHandler);
    }

    globalOutsideClickHandler = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target.closest('.table-columns-btn') && !target.closest('.table-columns-dropdown')) {
            columnsDropdown.style.display = 'none';
        }
        if (!target.closest('.table-status-filter')) {
            statusFilterWrapper.classList.remove('is-open');
        }
    };

    document.addEventListener('click', globalOutsideClickHandler);

    controls.appendChild(searchInput);
    controls.appendChild(statusFilterWrapper);
    controls.appendChild(funnelSelect);

    const inactiveLabel = document.createElement('label');
    inactiveLabel.className = 'checkbox-label';
    inactiveLabel.style.fontSize = '13px';
    inactiveLabel.style.whiteSpace = 'nowrap';

    const inactiveCheckbox = document.createElement('input');
    inactiveCheckbox.type = 'checkbox';
    inactiveCheckbox.checked = false;
    inactiveCheckbox.addEventListener('change', () => {
        showInactive = inactiveCheckbox.checked;
        updateTable();
    });

    inactiveLabel.appendChild(inactiveCheckbox);
    inactiveLabel.appendChild(document.createTextNode('Показать неактивных'));
    controls.appendChild(inactiveLabel);

    controls.appendChild(columnsBtn);
    controls.appendChild(exportBtn);
    controls.appendChild(columnsDropdown);
    container.appendChild(controls);

    // 2. Таблица
    const tableWrapper = document.createElement('div');
    tableWrapper.className = 'table-wrapper';
    const table = document.createElement('table');
    table.className = 'data-table';
    tableWrapper.appendChild(table);
    container.appendChild(tableWrapper);

    // 3. Фильтрация и отрисовка
    const updateTable = () => {
        const query = searchInput.value.toLowerCase().trim();

        filteredClients = allClients.filter((c) => {
            if (Boolean(c.isInactive) !== showInactive) return false;
            if (selectedStatus && c.status !== selectedStatus) return false;
            if (selectedFunnel) {
                const clientFunnel = (c.directionAndFunnel || '').split(':')[0].trim();
                if (clientFunnel !== selectedFunnel) return false;
            }
            if (query) {
                const fields = [
                    c.name,
                    c.parserCompanyName,
                    c.originalCompanyName,
                    c.leadId,
                    c.originalCompanyINN,
                    c.directionAndFunnel,
                    c.description
                ]
                    .filter(Boolean)
                    .map(String);
                if (!fields.some((f) => f.toLowerCase().includes(query))) return false;
            }
            return true;
        });

        if (sortKey !== null) {
            const key = sortKey;
            filteredClients.sort((a, b) => {
                const aVal = String(a[key] ?? '');
                const bVal = String(b[key] ?? '');
                return sortAsc ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
            });
        }

        renderTableBody();
    };

    externalFilterSetter = (funnel: string, status: string) => {
        selectedFunnel = funnel;
        selectedStatus = status;
        funnelSelect.value = funnel;
        updateTriggerLabel();
        buildFilterOptions();
        updateTable();
    };
    const renderTableBody = () => {
        table.innerHTML = '';

        const visibleCols = activeColumns.filter((c) => c.visible);

        // Заголовок
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        visibleCols.forEach((col) => {
            const th = document.createElement('th');
            th.textContent = col.label;
            if (col.key === 'description') {
                th.classList.add('table-col-description');
            }
            if (col.sortable) {
                th.style.cursor = 'pointer';
                th.addEventListener('click', () => {
                    if (sortKey === col.key) {
                        sortAsc = !sortAsc;
                    } else {
                        sortKey = col.key as keyof Client;
                        sortAsc = true;
                    }
                    updateTable();
                });
                if (sortKey === col.key) {
                    th.textContent += sortAsc ? ' ▲' : ' ▼';
                }
            }
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        // Тело
        const tbody = document.createElement('tbody');
        filteredClients.forEach((client) => {
            const row = document.createElement('tr');
            row.title = 'Зажмите левую кнопку мыши на строке (1.2 сек.), чтобы удалить сделку из базы';

            visibleCols.forEach((col) => {
                const td = document.createElement('td');

                if (col.key === 'name') {
                    const labelText = client.isInactive ? `${client.name} [неактивна]` : client.name;
                    if (client.leadUrl) {
                        const a = document.createElement('a');
                        a.href = resolveEntityUrl(baseUrl, client.leadUrl);
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        a.textContent = labelText;
                        a.title = 'Открыть сделку в amoCRM';
                        a.className = 'table-entity-link';
                        td.appendChild(a);
                    } else {
                        td.textContent = labelText;
                    }
                    if (client.isInactive) {
                        td.style.opacity = '0.65';
                    }
                } else if (col.key === 'originalCompanyName') {
                    const compName = client.originalCompanyName || '';
                    if (compName && client.companyUrl) {
                        const a = document.createElement('a');
                        a.href = resolveEntityUrl(baseUrl, client.companyUrl);
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        a.textContent = compName;
                        a.title = 'Открыть карточку компании в amoCRM';
                        a.className = 'table-entity-link';
                        td.appendChild(a);
                    } else {
                        td.textContent = compName;
                    }
                } else if (col.key === 'description') {
                    td.className = 'table-col-description';
                    td.textContent = client.description || '';
                } else if (col.formatter) {
                    const result = col.formatter(client);
                    if (result instanceof HTMLElement) {
                        td.appendChild(result);
                    } else {
                        td.innerHTML = result;
                    }
                } else {
                    const value = client[col.key as keyof Client];
                    td.textContent = value == null ? '' : String(value);
                }
                row.appendChild(td);
            });

            // Удержание левой кнопки мыши для удаления строки (1.2 сек.)
            let isHolding = false;
            let holdTimeout: ReturnType<typeof setTimeout> | null = null;
            let startX = 0;
            let startY = 0;

            const cancelHold = () => {
                if (!isHolding) return;
                isHolding = false;
                row.classList.remove('is-deleting');
                if (holdTimeout) {
                    clearTimeout(holdTimeout);
                    holdTimeout = null;
                }
            };

            row.addEventListener('mousedown', (e: MouseEvent) => {
                const target = e.target as HTMLElement;
                if (e.button !== 0 || target.closest('a, button, input, select')) {
                    return;
                }

                isHolding = true;
                startX = e.clientX;
                startY = e.clientY;
                row.classList.add('is-deleting');

                holdTimeout = setTimeout(() => {
                    if (isHolding) {
                        isHolding = false;
                        row.classList.remove('is-deleting');
                        void storage.deleteClient(client.id);
                    }
                }, 1200);
            });

            row.addEventListener('mousemove', (e: MouseEvent) => {
                if (!isHolding) return;
                const distance = Math.hypot(e.clientX - startX, e.clientY - startY);
                if (distance > 10) {
                    cancelHold();
                }
            });

            row.addEventListener('mouseup', cancelHold);
            row.addEventListener('mouseleave', cancelHold);

            tbody.appendChild(row);
        });
        table.appendChild(tbody);
    };

    // ==== ЛОГИКА ЭКСПОРТА В EXCEL ====
    exportBtn.addEventListener('click', () => {
        if (filteredClients.length === 0) {
            alert('Нет данных для экспорта (таблица пуста).');
            return;
        }

        const visibleCols = activeColumns.filter((c) => c.visible);

        exportToExcel(
            filteredClients,
            [
                ...visibleCols.map((col) => ({
                    header: col.label,
                    width:
                        col.key === 'originalCompanyINN' || col.key === 'leadId'
                            ? 16
                            : col.key === 'description'
                                ? 50
                                : undefined,
                    value: (client: Client) => {
                        if (col.key === 'status') {
                            const cfg = currentStatusConfig[client.status];
                            return cfg ? cfg.label : client.status;
                        }
                        if (col.key === 'aiRecommendedStatus') {
                            if (!client.aiRecommendedStatus) return '';
                            const cfg = currentStatusConfig[client.aiRecommendedStatus];
                            return cfg ? cfg.label : client.aiRecommendedStatus;
                        }
                        if (col.key === 'name') {
                            return client.isInactive ? `${client.name} [неактивна]` : client.name;
                        }
                        if (col.key === 'aiScore') {
                            return client.aiScore ?? '';
                        }
                        if (col.formatter) {
                            const res = col.formatter(client);
                            if (typeof res === 'string') {
                                return res.replace(/<[^>]*>/g, '').trim();
                            }
                            if (res instanceof HTMLElement) {
                                return res.textContent || '';
                            }
                        }
                        const v = client[col.key as keyof Client];
                        return v == null ? '' : String(v);
                    }
                })),
                {
                    header: 'Ссылка на сделку',
                    value: (client: Client) => (client.leadUrl ? resolveEntityUrl(baseUrl, client.leadUrl) : '')
                },
                {
                    header: 'Ссылка на компанию',
                    value: (client: Client) => (client.companyUrl ? resolveEntityUrl(baseUrl, client.companyUrl) : '')
                }
            ],
            'Аналитика сделок',
            'amo-analytics'
        );
    });

    if (globalStorageListener) {
        chrome.storage.onChanged.removeListener(globalStorageListener);
    }

    globalStorageListener = (changes, namespace) => {
        if (namespace !== 'local') return;
        if (changes[STORAGE_KEYS.customStatusColors]) {
            currentStatusConfig = mergeStatusConfig(changes[STORAGE_KEYS.customStatusColors].newValue);
            updateTriggerLabel();
            buildFilterOptions();
            updateTable();
        }
        if (changes[STORAGE_KEYS.clients]) {
            void storage.getAllClients().then((clients) => {
                allClients = clients;
                rebuildFunnelOptions();
                updateTable();
            });
        }
    };

    chrome.storage.onChanged.addListener(globalStorageListener);

    // 4. Загрузка данных
    const load = async () => {
        const settings = await settingsService.getSettings();
        baseUrl = settings.baseUrl || '';
        currentStatusConfig = await statusConfigService.getConfig();
        updateTriggerLabel();
        buildFilterOptions();
        allClients = await storage.getAllClients();
        rebuildFunnelOptions();
        updateTable();
    };

    searchInput.addEventListener('input', updateTable);

    void load();
}

// ====НАСТРОЙКИ===============================================

function escapeHtmlAttr(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function saveTableSettings(): Promise<void> {
    const settings: TableSettings = {
        visibleColumns: activeColumns.filter((c) => c.visible).map((c) => c.key as string)
    };
    await chrome.storage.local.set({ [STORAGE_KEYS.tableSettings]: settings });
}

export async function loadTableSettings(): Promise<void> {
    const result = await chrome.storage.local.get(STORAGE_KEYS.tableSettings);
    const settings = result[STORAGE_KEYS.tableSettings] as TableSettings | undefined;
    if (!settings) return;

    const visible = new Set(settings.visibleColumns);
    activeColumns.forEach((c) => {
        const key = c.key as string;
        if (visible.has(key)) {
            c.visible = true;
        } else if (settings.visibleColumns.includes(key)) {
            c.visible = false;
        }
    });
}
