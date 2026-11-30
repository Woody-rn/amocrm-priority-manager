import type { Client, ClientStatus, StatusConfig, StatusGroup } from '../shared/types';
import { STATUS_CONFIG, STATUS_ORDER, GROUP_LABELS, GROUP_ORDER } from '../shared/statuses';
import { getIcon, getStatusIconBox } from '../shared/icons';

// ====TYPES==================================================

export interface FilterState {
    selectedStatuses: Set<ClientStatus>;
    expandedGroups: Set<StatusGroup>;
    searchQuery: string;
}

export interface FilterCallbacks {
    onChange: (state: FilterState, needsRerender: boolean) => void;
    onExpandChange?: (state: FilterState) => void;
}

// ====FILTERS CONTROLLER=====================================

export class FiltersController {
    private readonly state: FilterState;
    private readonly callbacks: FilterCallbacks;
    private readonly allowedStatuses: string[];
    private readonly statusConfig: Record<ClientStatus, StatusConfig>;
    private searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

    constructor(
        private readonly container: HTMLElement,
        initialState: FilterState,
        callbacks: FilterCallbacks,
        allowedStatuses: string[] = [],
        statusConfig: Record<ClientStatus, StatusConfig> = STATUS_CONFIG
    ) {
        this.state = initialState;
        this.callbacks = callbacks;
        this.allowedStatuses = allowedStatuses;
        this.statusConfig = statusConfig;
    }

    render(allClients: Client[]): void {
        this.container.innerHTML = '';

        // Предварительный подсчёт клиентов по статусам за один проход
        const countsByStatus = new Map<ClientStatus, number>();
        for (const client of allClients) {
            countsByStatus.set(client.status, (countsByStatus.get(client.status) ?? 0) + 1);
        }

        // ====ПОИСК==========================================
        const searchWrapper = document.createElement('div');
        searchWrapper.className = 'filters-search';

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'filters-search__input';
        searchInput.placeholder = 'Поиск по всем полям...';
        searchInput.value = this.state.searchQuery;

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'filters-search__clear';
        clearBtn.innerHTML = getIcon('close', 12);
        clearBtn.style.display = this.state.searchQuery ? 'flex' : 'none';

        searchInput.addEventListener('input', () => {
            this.state.searchQuery = searchInput.value;
            clearBtn.style.display = searchInput.value ? 'flex' : 'none';

            if (this.searchDebounceTimer) {
                clearTimeout(this.searchDebounceTimer);
            }
            this.searchDebounceTimer = setTimeout(() => {
                this.searchDebounceTimer = null;
                this.callbacks.onChange(this.state, false);
            }, 150);
        });

        clearBtn.addEventListener('click', () => {
            if (this.searchDebounceTimer) {
                clearTimeout(this.searchDebounceTimer);
                this.searchDebounceTimer = null;
            }
            searchInput.value = '';
            this.state.searchQuery = '';
            clearBtn.style.display = 'none';
            this.callbacks.onChange(this.state, true);
            searchInput.focus();
        });

        searchWrapper.appendChild(searchInput);
        searchWrapper.appendChild(clearBtn);
        this.container.appendChild(searchWrapper);

        // ====ГРУППЫ=========================================
        const groupsWrapper = document.createElement('div');
        groupsWrapper.className = 'filters-groups';

        GROUP_ORDER.forEach((group) => {
            const groupStatuses = STATUS_ORDER.filter(
                (s) => this.statusConfig[s].group === group && this.allowedStatuses.includes(s)
            );

            if (groupStatuses.length === 0) return;

            const isExpanded = this.state.expandedGroups.has(group);

            const groupDiv = document.createElement('div');
            groupDiv.className = `filters-group ${isExpanded ? 'is-expanded' : ''}`;

            const header = document.createElement('div');
            header.className = 'filters-group__header';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'filters-group__checkbox';

            const selectedCount = groupStatuses.filter((s) => this.state.selectedStatuses.has(s)).length;
            checkbox.checked = selectedCount === groupStatuses.length;
            checkbox.indeterminate = selectedCount > 0 && selectedCount < groupStatuses.length;

            checkbox.addEventListener('click', (e) => {
                e.stopPropagation();
            });

            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    groupStatuses.forEach((s) => this.state.selectedStatuses.add(s));
                } else {
                    groupStatuses.forEach((s) => this.state.selectedStatuses.delete(s));
                }
                this.callbacks.onChange(this.state, true);
            });

            const label = document.createElement('span');
            label.className = 'filters-group__label';

            const groupCount = groupStatuses.reduce(
                (sum, st) => sum + (countsByStatus.get(st) ?? 0),
                0
            );

            label.innerHTML = `
                <span class="filters-group__title">${GROUP_LABELS[group]}</span>
                <span class="filters-group__count">${groupCount}</span>
            `;

            const expandBtn = document.createElement('button');
            expandBtn.type = 'button';
            expandBtn.className = 'filters-group__expand';
            expandBtn.innerHTML = getIcon('chevronRight', 14);

            header.appendChild(checkbox);
            header.appendChild(label);
            header.appendChild(expandBtn);
            groupDiv.appendChild(header);

            const items = document.createElement('div');
            items.className = 'filters-group__items';
            items.style.display = isExpanded ? 'flex' : 'none';

            groupStatuses.forEach((status) => {
                const config = this.statusConfig[status];
                const row = document.createElement('label');
                row.className = 'filters-group__item';

                const itemCheckbox = document.createElement('input');
                itemCheckbox.type = 'checkbox';
                itemCheckbox.className = 'filters-group__item-checkbox';
                itemCheckbox.checked = this.state.selectedStatuses.has(status);

                itemCheckbox.addEventListener('change', () => {
                    if (itemCheckbox.checked) {
                        this.state.selectedStatuses.add(status);
                    } else {
                        this.state.selectedStatuses.delete(status);
                    }
                    this.callbacks.onChange(this.state, true);
                });

                const icon = document.createElement('span');
                icon.className = 'filters-group__item-icon';
                icon.innerHTML = getStatusIconBox(config, 18, 11);

                const name = document.createElement('span');
                name.className = 'filters-group__item-name';
                name.textContent = config.label;

                const count = document.createElement('span');
                count.className = 'filters-group__item-count';
                count.textContent = String(countsByStatus.get(status) ?? 0);

                row.appendChild(itemCheckbox);
                row.appendChild(icon);
                row.appendChild(name);
                row.appendChild(count);
                items.appendChild(row);
            });

            // Клик по заголовку группы только раскрывает/сворачивает аккордеон без перерисовки списка
            header.addEventListener('click', (e) => {
                if ((e.target as HTMLElement).closest('.filters-group__checkbox')) return;

                e.preventDefault();
                e.stopPropagation();

                const currentlyExpanded = this.state.expandedGroups.has(group);
                if (currentlyExpanded) {
                    this.state.expandedGroups.delete(group);
                    groupDiv.classList.remove('is-expanded');
                    items.style.display = 'none';
                } else {
                    this.state.expandedGroups.add(group);
                    groupDiv.classList.add('is-expanded');
                    items.style.display = 'flex';
                }

                if (this.callbacks.onExpandChange) {
                    this.callbacks.onExpandChange(this.state);
                } else {
                    this.callbacks.onChange(this.state, false);
                }
            });

            groupDiv.appendChild(items);
            groupsWrapper.appendChild(groupDiv);
        });

        this.container.appendChild(groupsWrapper);

        // ====СБРОС=========================================
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'filters-reset';
        resetBtn.textContent = 'Сбросить фильтры';
        resetBtn.addEventListener('click', () => {
            this.state.selectedStatuses = new Set(this.allowedStatuses as ClientStatus[]);
            this.state.expandedGroups = new Set();
            this.state.searchQuery = '';
            this.callbacks.onChange(this.state, true);
        });
        this.container.appendChild(resetBtn);
    }
}

// ====FILTER LOGIC===========================================

export function applyFilters(clients: Client[], state: FilterState, allowedStatuses: string[]): Client[] {
    const query = state.searchQuery.toLowerCase().trim();

    return clients.filter((client) => {
        if (!allowedStatuses.includes(client.status)) {
            return false;
        }

        if (!state.selectedStatuses.has(client.status)) {
            return false;
        }

        if (query) {
            const fields = [
                client.name,
                client.parserCompanyName,
                client.originalCompanyName,
                client.leadId,
                client.originalCompanyINN
            ].filter(Boolean) as string[];

            const matches = fields.some((f) =>
                f.toLowerCase().includes(query)
            );
            if (!matches) return false;
        }

        return true;
    });
}

// ====DEFAULT STATE==========================================

export function createDefaultFilterState(allowedStatuses: ClientStatus[] = STATUS_ORDER): FilterState {
    return {
        selectedStatuses: new Set(allowedStatuses),
        expandedGroups: new Set<StatusGroup>(),
        searchQuery: ''
    };
}
