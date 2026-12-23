/**
 * Константы проекта: URL, ключи хранилища, селекторы, настройки.
 */

// ====URL / СТРАНИЦЫ==========================================

export const URL_PATTERNS = {
    todo: /\/todo/,
    leadsList: /\/leads\/list\//,
    leadsDetail: /\/leads\/detail/
} as const;

export type PageType = 'todo' | 'leadsList' | 'leadsDetail';

export const SELECTORS = {
    todo: 'a.js-navigate-link[href*="/leads/detail/"]',
    leadsList: 'a.js-navigate-link[href*="/leads/detail/"]',
    leadsDetail: 'textarea#person_n',
} as const;

// ====CHROME STORAGE==========================================

export const STORAGE_KEYS = {
    clients: 'clients',
    handlePosition: 'handlePosition',
    changelogCache: 'changelogCache',
    helpOpen: 'helpOpen',
    filterState: 'filterState',
    settings: 'settings',
    sidebarCollapsedState: 'sidebarCollapsedState',
    sidebarWidth: 'sidebarWidth',
    diagnosticsEnabled: 'diagnosticsEnabled',
    diagnosticsLog: 'diagnosticsLog',
    tableSettings: 'tableSettings',
    highlightedStatuses: 'highlightedStatuses',
    quickFilterStatuses: 'quickFilterStatuses',
    groupTasksByDate: 'groupTasksByDate',
    customStatusColors: 'customStatusColors',
    lastApiSyncAt: 'lastApiSyncAt',
    aiPanelWidth: 'aiPanelWidth',
    kodeksRegistry: 'kodeksRegistry',
    lastKodeksSyncAt: 'lastKodeksSyncAt',
    showKodeksInTodo: 'showKodeksInTodo',
    kodeksBatchState: 'kodeksBatchState',
    nostroyRegistry: 'nostroyRegistry',
    noprizRegistry: 'noprizRegistry',
    fsaRegistry: 'fsaRegistry',
    lossAnalysisCache: 'amoLossAnalysisV1'
} as const;



// ====SIDEBAR HANDLE (ручка "Панель")========================

export const SIDEBAR_DEFAULT_WIDTH = 400;
export const SIDEBAR_MIN_WIDTH = 320;
export const SIDEBAR_MAX_WIDTH = 800;

// ====AI PANEL================================================

export const AI_PANEL_DEFAULT_WIDTH = 420;
export const AI_PANEL_MIN_WIDTH = 320;
export const AI_PANEL_MAX_WIDTH = 850;

// ====UI======================================================

export const PANEL_HIDE_DELAY = 100;

// ====AMOCRM API v4===========================================

export const AMO_API_CONFIG = {
    innFieldId: 1699317,
    closedStatusIds: [142, 143] as const,
    pageLimit: 250,
    requestDelayMs: 250,
    aiTasksLimit: 250,
    aiNotesLimit: 100,
    aiMaxContextNotes: 100
} as const;

// ====KODEKS MONITORING=======================================

// ====KODEKS MONITORING=======================================

export const KODEKS_CONFIG = {
    baseUrl: 'https://search.kodeks.ru',
    requestDelayMs: 500,
    autoSyncIntervalMs: 24 * 60 * 60 * 1000, // 1 раз в 24 часа
    ourCompanyKeyword: 'инфоиндастри'
} as const;

