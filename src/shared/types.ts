import type { IconName } from './icons';

// ====СТАТУСЫ================================================

export type ClientStatus =
    | 'new'                      // Новый
    | 'hot'                      // Горячий
    | 'warm'                     // Тёплый
    | 'active'                   // Действующий
    | 'renewal'                  // Продление
    | 'cold_competitor_software' // Конкурент ПО
    | 'cold_competitor_dealer'   // Конкурент-дилер
    | 'cold_refusal_demo'        // После демо
    | 'cold_refusal_start'       // На старте
    | 'passive'                  // Пассивный интерес
    | 'unclear'                  // На уточнении
    | 'dead'                     // Нет связи
    | 'not_target'               // Нецелевой
    | 'wild'                     // Wild
    | 'unknown';                 // Неизвестный статус

export type StatusGroup = 'active' | 'current' | 'cold' | 'archive' | 'wild';

export interface StatusConfig {
    label: string;
    fullLabel: string;
    icon: IconName;   // Ключ SVG-иконки из src/shared/icons.ts
    emoji: string;    // Текстовый фолбэк для нативных <select>/<option>
    color: string;
    className: string;
    group: StatusGroup;
    description: string;
    savable: boolean;
}

export type StatusColorOverrides = Partial<Record<ClientStatus, string>>;
export type StatusConfigMap = Record<ClientStatus, StatusConfig>;

// ====КЛИЕНТ=================================================

export interface Client {
    id: string;
    name: string;
    status: ClientStatus;
    leadId: string | null;
    leadUrl: string | null;

    parserCompanyName: string | null;
    originalCompanyName: string | null;
    originalCompanyINN: string | null;
    companyUrl: string | null;
    directionAndFunnel: string | null;

    createdAt: string;
    updatedAt: string;

    // ====ИИ-ПОЛЯ====
    description: string | null;
    aiRecommendedStatus: ClientStatus | null;
    aiScore: number | null;
    aiLastAnalyzedAt: string | null;

    // ====АРХИВ СИНХРОНИЗАЦИИ====
    isInactive?: boolean;
}

// ====CHANGELOG==============================================

export interface ChangelogCache {
    data: ChangelogData;
    version: string;
    timestamp: number;
}

export interface ChangelogVersion {
    version: string;
    changes: string[];
}

export interface ChangelogData {
    versions: ChangelogVersion[];
}

// ====ТАБЛИЦА================================================

export interface TableColumn {
    key: keyof Client | 'actions';
    label: string;
    visible: boolean;
    sortable?: boolean;
    formatter?: (client: Client) => string | HTMLElement;
}

export interface TableSettings {
    visibleColumns: string[];
}

// ====KODEKS MONITORING=======================================

export type KodeksAssignState =
    | 'free'            // Свободна для закрепления
    | 'assigned_other'  // Закреплена за другим дилером / действующий у конкурента (ТЭ или NormaCS)
    | 'assigned_us'     // Закреплена за нами (ИнфоИндастри)
    | 'stop_list'       // В стоп-листе (пауза после прошлого закрепления до даты till)
    | 'not_found';      // ИНН не найден в ЕГРЮЛ/Кодексе

export interface KodeksCheckResult {
    inn: string;
    state: KodeksAssignState;
    companyName: string | null;
    partnerName: string | null;
    till: string | null;       // Дата окончания закрепления (если указана)
    rawText: string;           // Исходный статус (например, "ТЭ: Организация доступна...")
    checkedAt: string;         // ISO-дата последней проверки
}

export interface KodeksBatchState {
    isRunning: boolean;
    total: number;
    processed: number;
    currentInn: string | null;
    error?: string | null;
    authRequired?: boolean;
    silent?: boolean;
}

export type KodeksRegistryMap = Record<string, KodeksCheckResult>;

export type NostroyMemberState = 'active' | 'excluded' | 'not_found';

export interface NostroyCheckResult {
    inn: string;
    state: NostroyMemberState;
    memberId: number | null;
    sroName: string;
    sroRegNumber: string;
    regDate: string;
    exclusionDate: string;
    director: string;
    checkedAt: string;
}

export type NostroyRegistryMap = Record<string, NostroyCheckResult>;

export type NoprizMemberState = 'active' | 'excluded' | 'not_found';

export interface NoprizCheckResult {
    inn: string;
    state: NoprizMemberState;
    memberId: number | null;
    sroName: string;
    sroRegNumber: string;
    regDate: string;
    exclusionDate: string;
    director: string;
    checkedAt: string;
}

export type NoprizRegistryMap = Record<string, NoprizCheckResult>;

export type FsaAccreditationState = 'active' | 'suspended' | 'terminated' | 'not_found';

export interface FsaCheckResult {
    inn: string;
    state: FsaAccreditationState;
    recordId: number | null;
    statusLabel: string;
    typeLabel: string;
    regNumber: string;
    labName: string;
    regDate: string;
    scopeDescription: string;
    checkedAt: string;
}

export type FsaRegistryMap = Record<string, FsaCheckResult>;
