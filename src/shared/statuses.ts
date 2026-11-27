import type { ClientStatus, StatusGroup, StatusConfig } from './types';

// ====КОНФИГ СТАТУСОВ========================================

export const STATUS_CONFIG: Record<ClientStatus, StatusConfig> = {
    // --- Активные ---
    new: {
        label: 'Новый',
        fullLabel: 'Новый',
        icon: 'statusNew',
        emoji: '✨',
        color: '#e91e63',
        className: 'priority-new',
        group: 'active',
        description: 'Свежий лид',
        savable: true
    },
    hot: {
        label: 'Горячий',
        fullLabel: 'Горячий',
        icon: 'statusHot',
        emoji: '🔥',
        color: '#4caf50',
        className: 'priority-hot',
        group: 'active',
        description: 'Высокая вероятность покупки',
        savable: true
    },
    warm: {
        label: 'Тёплый',
        fullLabel: 'Тёплый',
        icon: 'statusWarm',
        emoji: '🤔',
        color: '#ffeb3b',
        className: 'priority-warm',
        group: 'active',
        description: 'Интересуется, но не готов покупать сейчас',
        savable: true
    },

    // --- Действующие ---
    active: {
        label: 'Действующий',
        fullLabel: 'Действующий',
        icon: 'statusActive',
        emoji: '⭐',
        color: '#9c27b0',
        className: 'priority-active',
        group: 'current',
        description: 'Постоянные клиенты',
        savable: true
    },
    renewal: {
        label: 'Продление',
        fullLabel: 'Продление',
        icon: 'statusRenewal',
        emoji: '🔄',
        color: '#009688',
        className: 'priority-renewal',
        group: 'current',
        description: 'Действующие, подошёл срок продления',
        savable: true
    },

    // --- Холодные ---
    cold_competitor_software: {
        label: 'Конкурент ПО',
        fullLabel: 'Конкурент ПО (Холодный)',
        icon: 'statusColdSoftware',
        emoji: '⚔️',
        color: '#5b8add',
        className: 'priority-cold',
        group: 'cold',
        description: 'Пользуется аналогичным ПО (Гарант / КонсультантПлюс)',
        savable: true
    },
    cold_competitor_dealer: {
        label: 'Конкурент-дилер',
        fullLabel: 'Конкурент-дилер (Холодный)',
        icon: 'statusColdDealer',
        emoji: '🏷️',
        color: '#5b8add',
        className: 'priority-cold-dealer',
        group: 'cold',
        description: 'nanoCAD есть, но куплен у другого дилера',
        savable: true
    },
    cold_refusal_demo: {
        label: 'После демо/теста',
        fullLabel: 'Отказ после демо/теста (Холодный)',
        icon: 'statusColdDemo',
        emoji: '📉',
        color: '#5b8add',
        className: 'priority-cold',
        group: 'cold',
        description: 'Провели презентацию, но клиент осознанно сказал «нет»',
        savable: true
    },
    cold_refusal_start: {
        label: 'На старте',
        fullLabel: 'Отказ на старте (Холодный)',
        icon: 'statusColdStart',
        emoji: '🥶',
        color: '#5b8add',
        className: 'priority-cold',
        group: 'cold',
        description: 'Позвонили первый раз, сразу отказался',
        savable: true
    },
    passive: {
        label: 'Пассивный интерес',
        fullLabel: 'Пассивный интерес (Холодный)',
        icon: 'statusPassive',
        emoji: '🐢',
        color: '#5b8add',
        className: 'priority-passive',
        group: 'cold',
        description: 'Вежливо общается, но уклоняется от действий и тянет время',
        savable: true
    },

    // --- Архив ---
    unclear: {
        label: 'На уточнении',
        fullLabel: 'На уточнении',
        icon: 'statusUnclear',
        emoji: '❓',
        color: '#e0e0e0',
        className: 'priority-unclear',
        group: 'archive',
        description: 'Пока непонятно, куда отнести',
        savable: true
    },
    dead: {
        label: 'Нет связи',
        fullLabel: 'Нет связи',
        icon: 'statusDead',
        emoji: '📵',
        color: '#757575',
        className: 'priority-dead',
        group: 'archive',
        description: 'Недоступен. Ликвидация, долг или не берут трубку',
        savable: true
    },
    not_target: {
        label: 'Нецелевой',
        fullLabel: 'Нецелевой',
        icon: 'statusNotTarget',
        emoji: '🚫',
        color: '#757575',
        className: 'priority-not-target',
        group: 'archive',
        description: 'Нецелевой клиент. Вывод из воронки навсегда',
        savable: true
    },

    // --- Специальные ---
    wild: {
        label: 'Wild',
        fullLabel: 'Wild',
        icon: 'statusWild',
        emoji: '🍒',
        color: '#81d4fa',
        className: 'priority-wild',
        group: 'wild',
        description: 'Компания не из нашей БД',
        savable: false
    },
    unknown: {
        label: 'Неизвестно',
        fullLabel: 'Неизвестный статус',
        icon: 'statusUnknown',
        emoji: '❓',
        color: '#9e9e9e',
        className: 'priority-unknown',
        group: 'wild',
        description: 'Статус не распознан (требует проверки)',
        savable: false
    }
};

export const STATUS_ORDER: ClientStatus[] = [
    'new', 'hot', 'warm',
    'active', 'renewal',
    'cold_competitor_software', 'cold_competitor_dealer', 'cold_refusal_demo', 'cold_refusal_start', 'passive',
    'unclear', 'dead', 'not_target'
];

export const GROUP_ORDER: StatusGroup[] = [
    'active',
    'current',
    'cold',
    'archive'
];

export const GROUP_LABELS: Record<StatusGroup, string> = {
    active: 'Активные',
    current: 'Действующие',
    cold: 'Холодные',
    archive: 'Архив',
    wild: 'Wild'
};
