export type LossStage = 'before_demo' | 'after_demo';

export interface LossReasonCategoryDef {
    id: string;
    stage: LossStage;
    label: string;
    hint: string;
}

export const LOSS_REASON_CATEGORIES: LossReasonCategoryDef[] = [
    // 1. Отказ от демонстрации (ранний этап)
    {
        id: 'before_competitor_active',
        stage: 'before_demo',
        label: 'Уже закрыта потребность конкурентом',
        hint: 'Используют AutoCAD, Компас-3D, Гарант, КонсультантПлюс и не видят смысла смотреть замену'
    },
    {
        id: 'before_pirate_or_old',
        stage: 'before_demo',
        label: 'Используют нелицензионное / старое ПО',
        hint: 'Работают на нелицензионных или старых бессрочных версиях без планов на покупку'
    },
    {
        id: 'before_no_projects',
        stage: 'before_demo',
        label: 'Нет актуальных проектов / пауза',
        hint: 'Нет текущих объектов строительства, проектирования или проверок'
    },
    {
        id: 'before_no_lpr',
        stage: 'before_demo',
        label: 'Не вышли на ЛПР / барьер секретаря',
        hint: 'Общение застряло на секретаре или снабжении, главный инженер / ГИП не включился'
    },
    {
        id: 'before_not_target',
        stage: 'before_demo',
        label: 'Нецелевой профиль компании',
        hint: 'Нет проектного отдела, стройки или аккредитованной лаборатории'
    },

    // 2. Отказ после демонстрации / КП (поздний этап)
    {
        id: 'after_functional_gap',
        stage: 'after_demo',
        label: 'Не хватило функционала / специфика задач',
        hint: 'Нет нужного модуля, привычка к интерфейсу конкурента или несовместимость форматов'
    },
    {
        id: 'after_no_budget_now',
        stage: 'after_demo',
        label: 'Нет бюджета в текущем периоде (отложили)',
        hint: 'Продукт понравился, но не заложен в бюджет этого квартала/года'
    },
    {
        id: 'after_low_value_price',
        stage: 'after_demo',
        label: 'Не увидели окупаемость / дорого',
        hint: 'Клиент сравнивает цену в лоб с альтернативой и не увидел выгоды перехода'
    },
    {
        id: 'after_license_terms',
        stage: 'after_demo',
        label: 'Неудобные условия лицензирования / оплаты',
        hint: 'Нужна бессрочная лицензия вместо подписки, постоплата или не устроили условия ТЭ'
    },
    {
        id: 'after_ghosted_after_kp',
        stage: 'after_demo',
        label: 'Пропал контакт после КП (тихий слив)',
        hint: 'Клиент взял коммерческое предложение и перестал отвечать на звонки и письма'
    }
];

export const LOSS_CATEGORY_MAP = new Map<string, LossReasonCategoryDef>(
    LOSS_REASON_CATEGORIES.map((c) => [c.id, c])
);
