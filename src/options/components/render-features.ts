import type { ClientStatus, StatusConfig } from '../../shared/types';
import { GROUP_LABELS, GROUP_ORDER, STATUS_ORDER } from '../../shared/statuses';
import { getIcon, getStatusBadge, type IconName } from '../../shared/icons';

interface FeatureSectionDef {
    id: string;
    navLabel: string;
    pageTitle: string;
    icon: IconName;
    buildContent: (card: HTMLElement, statusConfig: Record<ClientStatus, StatusConfig>) => void;
}

let activeFeatureSectionId = 'about';

const FEATURE_SECTIONS: FeatureSectionDef[] = [
    {
        id: 'about',
        navLabel: 'О расширении',
        pageTitle: 'Что это и зачем нужно?',
        icon: 'info',
        buildContent: (card) => {
            card.innerHTML = `
                <p class="feature-lead" style="margin-top: 0;">
                    <strong>AMO CRM Priority Manager</strong> — инструмент для визуальной приоритизации,
                    быстрой маркировки и ИИ-анализа сделок менеджера в amoCRM.
                </p>
                <p class="feature-text">
                    Каждой сделке присваивается цветной статус, который с первого взгляда показывает
                    <strong>отношение клиента к продукту и реальный приоритет работы</strong>: кто готов к покупке,
                    кто использует ПО конкурентов, а на кого не стоит тратить время.
                </p>
                <div class="feature-callout feature-callout--info">
                    ${getIcon('statusNew', 16)}
                    <span>
                        Цветовая подсветка строк и бейджи работают в списке задач (<code>/todo</code>),
                        в общем списке сделок (<code>/leads/list</code>) и внутри карточки клиента.
                        Полный перечень значений смотрите в разделе <strong>«Справочник статусов»</strong>.
                    </span>
                </div>
            `;
        }
    },
    {
        id: 'usage',
        navLabel: 'Как пользоваться',
        pageTitle: 'Как пользоваться?',
        icon: 'panel',
        buildContent: (card) => {
            card.innerHTML = `
                <div class="feature-onboarding-box" style="margin-top: 0;">
                    <div class="feature-onboarding-title">
                        ${getIcon('statusHot', 15)} Первый запуск: автоматическая загрузка базы
                    </div>
                    <ol class="help-instructions feature-onboarding-list">
                        <li>
                            <strong>Автоматический импорт через API:</strong> просто откройте любую страницу
                            amoCRM — в правом верхнем углу появится индикатор загрузки, и расширение само
                            соберёт в локальную базу все ваши активные сделки вместе с воронками, названиями
                            компаний, ссылками и ИНН. Листать страницы вручную больше не нужно.
                        </li>
                        <li>
                            <strong>Ручное и фоновое обновление:</strong> периодичность автосинхронизации
                            задаётся на вкладке <em>«Настройки»</em> (по умолчанию — раз в 12 часов), а при
                            необходимости обновить базу мгновенно можно кнопкой <strong>«Синхронизировать»</strong>
                            в боковой панели.
                        </li>
                    </ol>
                </div>

                <h4 class="feature-subheading">Ежедневная работа</h4>
                <ol class="help-instructions">
                    <li>
                        <strong>Выбор статуса сделки:</strong> наведите курсор на название сделки в списке
                        или карточке — появится панель быстрого выбора статуса. Если сделка новая и ещё не
                        попала в базу (<code>Wild</code>), расширение сразу подгрузит по ней компанию и ИНН.
                    </li>
                    <li>
                        <strong>Боковая панель (кнопка «Панель» справа):</strong> поиск по клиентам,
                        фильтрация по группам статусов, синхронизация с amoCRM и переход в карточки сделок.
                    </li>
                    <li>
                        <strong>Меню расширения (иконка в панели браузера):</strong> режим фокуса (быстрое
                        скрытие ненужных статусов без изменения базы), группировка задач по датам на
                        <code>/todo</code> и переход в аналитику или настройки.
                    </li>
                    <li>
                        <strong>Удаление сделки из базы:</strong> в боковой панели зажмите и удерживайте
                        карточку клиента левой кнопкой мыши (около 1.2 сек.) до заполнения красного индикатора.
                    </li>
                </ol>
            `;
        }
    },
    {
        id: 'statuses',
        navLabel: 'Справочник статусов',
        pageTitle: 'Справочник статусов',
        icon: 'statusActive',
        buildContent: (card, statusConfig) => {
            GROUP_ORDER.forEach((group) => {
                const groupStatuses = STATUS_ORDER.filter(
                    (st) => statusConfig[st].group === group
                );
                if (groupStatuses.length === 0) return;

                const groupEl = document.createElement('div');
                groupEl.className = 'help-group';

                const heading = document.createElement('h3');
                heading.textContent = GROUP_LABELS[group];
                groupEl.appendChild(heading);

                const list = document.createElement('div');
                list.className = 'help-status-list';

                groupStatuses.forEach((st) => {
                    const cfg = statusConfig[st];
                    const row = document.createElement('div');
                    row.className = 'help-status-row';
                    row.innerHTML = `
                        <div class="help-status-row__left">
                            ${getStatusBadge(cfg)}
                        </div>
                        <div class="help-status-row__right">
                            <div class="help-status-desc">${cfg.description}</div>
                        </div>
                    `;
                    list.appendChild(row);
                });

                groupEl.appendChild(list);
                card.appendChild(groupEl);
            });

            const sysGroup = document.createElement('div');
            sysGroup.className = 'help-group';
            sysGroup.innerHTML = '<h3>Специальные (системные)</h3>';

            const sysList = document.createElement('div');
            sysList.className = 'help-status-list';

            (['wild', 'unknown'] as ClientStatus[]).forEach((st) => {
                const cfg = statusConfig[st];
                const row = document.createElement('div');
                row.className = 'help-status-row help-status-row--tech';
                row.innerHTML = `
                    <div class="help-status-row__left">
                        ${getStatusBadge(cfg)}
                    </div>
                    <div class="help-status-row__right">
                        <div class="help-status-desc">${cfg.description}</div>
                    </div>
                `;
                sysList.appendChild(row);
            });

            sysGroup.appendChild(sysList);
            card.appendChild(sysGroup);
        }
    },
    {
        id: 'ai',
        navLabel: 'ИИ-Ассистент',
        pageTitle: 'ИИ-Ассистент и анализ сделок',
        icon: 'ai',
        buildContent: (card) => {
            card.innerHTML = `
                <p class="feature-lead" style="margin-top: 0;">
                    Внутри карточки сделки (<code>/leads/detail</code>) доступна выдвижная панель ИИ-анализа
                    (розовая кнопка с роботом справа).
                </p>
                <div class="help-logic">
                    <div class="help-logic-block">
                        <h4>Какие данные собираются для анализа</h4>
                        <ul>
                            <li>Основные параметры сделки: название, бюджет, воронка, текущий этап и реквизиты компании (ИНН).</li>
                            <li>Связанные сделки этой компании из вашей базы (чтобы учитывать историю по другим продуктам).</li>
                            <li>Все задачи по сделке и итоги их выполнения (<code>result</code>).</li>
                            <li>Примечания менеджеров, почтовая переписка по привязанным контактам и общие задачи компании.</li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Возможности панели и настройки</h4>
                        <ul>
                            <li><strong>Оценка и рекомендация:</strong> ИИ выставляет балл вероятности (0–100), предлагает подходящий статус из вашего профиля и формирует краткую выжимку с рекомендацией следующего шага.</li>
                            <li><strong>Инспектор данных (🔍):</strong> позволяет перед отправкой посмотреть точный текст промпта, собранного из amoCRM, без расхода токенов.</li>
                            <li><strong>Гибкая настройка:</strong> на вкладке <em>«Настройки → ИИ-Ассистент»</em> можно выбрать провайдера, модель и отредактировать системный промпт под свои правила оценки.</li>
                        </ul>
                    </div>
                </div>
            `;
        }
    },
    {
        id: 'sync',
        navLabel: 'Синхронизация и БД',
        pageTitle: 'Логика синхронизации и хранение данных',
        icon: 'cloud',
        buildContent: (card) => {
            card.innerHTML = `
                <div class="help-logic">
                    <div class="help-logic-block">
                        <h4>Автоматическая и ручная синхронизация через API amoCRM</h4>
                        <ul>
                            <li>
                                При первом входе, по расписанию из настроек (от 1 до 24 часов) или по кнопке
                                «Синхронизировать» в боковой панели расширение запрашивает все ваши активные
                                сделки, справочник воронок и реквизиты привязанных компаний.
                            </li>
                            <li>Новые сделки добавляются в локальную БД со статусом «Новый».</li>
                            <li>
                                Если сделка уже есть в БД — обновляются её название, этап воронки, название
                                компании, ссылка и ИНН, а присвоенный вами статус и результаты ИИ-анализа
                                не сбрасываются.
                            </li>
                            <li>
                                Каждая сделка привязывается строго к своему уникальному leadId, поэтому
                                повторные продажи по той же компании не конфликтуют друг с другом.
                            </li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Подсветка в интерфейсе amoCRM</h4>
                        <ul>
                            <li>
                                На страницах задач (<code>/todo</code>), списка сделок (<code>/leads/list</code>) и в карточке сделки
                                (<code>/leads/detail</code>) расширение мгновенно находит сделки в локальной БД по leadId,
                                подсвечивает строки и отображает бейдж статуса и счётчик связанных сделок компании (+N).
                            </li>
                            <li>
                                Смена статуса в любом месте сразу синхронизируется между всеми открытыми вкладками.
                            </li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Где хранятся данные и как не потерять базу</h4>
                        <ul>
                            <li>
                                Вся база клиентов хранится локально в хранилище браузера (<code>chrome.storage.local</code>).
                            </li>
                            <li>
                                Для переноса на другой компьютер или защиты от переустановки браузера
                                подключите Яндекс.Диск или используйте Экспорт JSON на вкладке
                                «Настройки → Синхронизация и бэкапы».
                            </li>
                        </ul>
                    </div>
                </div>
            `;
        }
    },
    {
        id: 'appearance',
        navLabel: 'Внешний вид',
        pageTitle: 'Персонализация и внешний вид',
        icon: 'columns',
        buildContent: (card) => {
            card.innerHTML = `
                <ul class="help-instructions">
                    <li>
                        На вкладке «Настройки → Статусы и цвета» можно скрыть неиспользуемые статусы — они пропадут
                        из меню быстрого выбора, боковой панели и графиков аналитики.
                    </li>
                    <li>
                        Кликните по любому бейджу статуса в настройках, чтобы задать собственный оттенок,
                        либо выберите один из 4 готовых наборов (включая «Colorblind-safe»).
                    </li>
                    <li>
                        Расширение само подбирает цвет текста и иконок на бейджах по стандарту WCAG 2.1,
                        чтобы они оставались читаемыми на любом фоне и в тёмной теме.
                    </li>
                    <li>
                        Ползунок прозрачности (0%–40%) позволяет настроить яркость подсветки строк
                        в amoCRM под ваш монитор с живым предпросмотром всех активных статусов.
                    </li>
                </ul>
            `;
        }
    }
];

export function renderFeatures(
    container: HTMLElement,
    statusConfig: Record<ClientStatus, StatusConfig>
): void {
    container.innerHTML = '';

    const layout = document.createElement('div');
    layout.className = 'settings-layout';

    const sidebar = document.createElement('aside');
    sidebar.className = 'settings-sidebar';

    const main = document.createElement('div');
    main.className = 'settings-main';

    const navButtons: HTMLButtonElement[] = [];
    const subpanels: HTMLElement[] = [];

    FEATURE_SECTIONS.forEach((sec) => {
        const isActive = sec.id === activeFeatureSectionId;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `settings-nav-item${isActive ? ' is-active' : ''}`;
        btn.innerHTML = `${getIcon(sec.icon, 16)}<span>${sec.navLabel}</span>`;

        const subpanel = document.createElement('div');
        subpanel.className = 'settings-subpanel';
        subpanel.style.display = isActive ? 'flex' : 'none';

        const heading = document.createElement('h2');
        heading.className = 'settings-page-title';
        heading.innerHTML = `${getIcon(sec.icon, 20)} ${sec.pageTitle}`;
        subpanel.appendChild(heading);

        const card = document.createElement('div');
        card.className = 'options-card';
        sec.buildContent(card, statusConfig);
        subpanel.appendChild(card);

        btn.addEventListener('click', () => {
            activeFeatureSectionId = sec.id;
            navButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
            subpanels.forEach((p) => {
                p.style.display = p === subpanel ? 'flex' : 'none';
            });
        });

        navButtons.push(btn);
        subpanels.push(subpanel);

        sidebar.appendChild(btn);
        main.appendChild(subpanel);
    });

    layout.appendChild(sidebar);
    layout.appendChild(main);
    container.appendChild(layout);
}