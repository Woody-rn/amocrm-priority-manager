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
                    быстрой маркировки, ИИ-анализа сделок и автоматической проверки компаний по реестрам в amoCRM.
                </p>
                <p class="feature-text">
                    Каждой сделке присваивается цветной статус, который с первого взгляда показывает
                    <strong>отношение клиента к продукту и реальный приоритет работы</strong>: кто готов к покупке,
                    кто использует ПО конкурентов, а на кого не стоит тратить время.
                </p>
                <div class="feature-callout feature-callout--info">
                    ${getIcon('statusNew', 16)}
                    <span>
                        Цветовая подсветка строк и бейджи статусов работают в списке задач (<code>/todo</code>),
                        в общем списке сделок (<code>/leads/list</code>) и в карточке сделки, а в правой колонке
                        «Виджеты» автоматически проверяются <strong>Кодекс (ТЭ)</strong>, <strong>СРО НОСТРОЙ</strong>,
                        <strong>СРО НОПРИЗ</strong> и <strong>Росаккредитация (ФСА)</strong>.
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
                            amoCRM — расширение само соберёт в локальную базу все ваши активные сделки и сделки
                            по вашим открытым задачам вместе с воронками, названиями компаний, ссылками и ИНН.
                        </li>
                        <li>
                            <strong>Ручное и фоновое обновление:</strong> периодичность автосинхронизации
                            задаётся на вкладке <em>«Настройки»</em> (там же отображается время последней и следующей
                            синхронизации), а обновить базу вручную можно кнопкой <strong>«Синхронизировать»</strong> в боковой панели.
                        </li>
                    </ol>
                </div>

                <h4 class="feature-subheading">Ежедневная работа</h4>
                <ol class="help-instructions">
                    <li>
                        <strong>Выбор статуса сделки:</strong> наведите курсор на название сделки в списке
                        или карточке — появится панель быстрого выбора статуса. Если сделка чужая и ещё не
                        была в базе (<code>Wild</code>), расширение сразу подгрузит её реквизиты и 
                        закрепит в вашей базе.
                    </li>
                    <li>
                        <strong>Связанные сделки компании (бейдж <code>+N</code>):</strong> при наведении на индикатор
                        <code>+N</code> открывается всплывающее меню со списком остальных ваших сделок по этой компании
                        и <strong>активных сделок коллег</strong> (в карточке сделки) — любая сделка открывается в новой вкладке по клику.
                    </li>
                    <li>
                        <strong>Боковая панель (кнопка «Панель» справа):</strong> поиск по клиентам,
                        фильтрация по группам статусов, синхронизация с amoCRM и переход в карточки сделок.
                    </li>
                    <li>
                        <strong>Меню расширения (иконка в панели браузера):</strong> режим фокуса (быстрое
                        скрытие ненужных статусов без изменения базы), группировка задач по датам и
                        включение/отключение маркеров Кодекса на <code>/todo</code>, а также переход 
                        в аналитику или настройки.
                    </li>
                    <li>
                        <strong>Аналитика и выгрузка в Excel:</strong> на вкладках <em>«Аналитика»</em> и
                        <em>«Мониторинг»</em> доступна кнопка <strong>«Экспорт в Excel»</strong> — таблицы
                        выгружаются в настоящий формат <code>.xlsx</code> с сохранением ИНН в текстовом виде.
                    </li>
                    <li>
                        <strong>Удаление сделки из базы:</strong> в боковой панели или в таблице 
                        Аналитики зажмите и удерживайте строку левой кнопкой мыши (около 1.2 сек.) 
                        до заполнения красного индикатора.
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
                            <li>Статус закрепления компании в системе Кодекс (ТЭ, NormaCS или стоп-лист), если проверка по ИНН уже выполнялась.</li>
                            <li>Связанные сделки этой компании из вашей базы (чтобы учитывать историю по другим продуктам).</li>
                            <li>Все задачи по сделке и итоги их выполнения (<code>result</code>).</li>
                            <li>Примечания менеджеров, почтовая переписка по привязанным контактам и общие задачи компании.</li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Возможности панели и настройки</h4>
                        <ul>
                            <li><strong>Поддержка GigaChat (Сбер):</strong> автоматический обмен Authorization key на временный OAuth-токен и отправка запросов в модель.</li>
                            <li><strong>Оценка и рекомендация:</strong> ИИ выставляет балл вероятности (0–100), предлагает подходящий статус из вашего профиля и формирует краткую выжимку с рекомендацией следующего шага.</li>
                            <li><strong>Инспектор данных (🔍):</strong> позволяет перед отправкой посмотреть точный текст промпта, собранного из amoCRM, без расхода токенов.</li>
                        </ul>
                    </div>
                </div>
            `;
        }
    },
    {
        id: 'ai-reports',
        navLabel: 'ИИ-Отчёты (Beta)',
        pageTitle: 'ИИ-Отчёты по портфелю сделок (Экспериментальная функция)',
        icon: 'warning',
        buildContent: (card) => {
            card.innerHTML = `
                <div class="feature-callout feature-callout--info" style="margin-top: 0; margin-bottom: 14px;">
                    ${getIcon('warning', 16)}
                    <span>
                        <strong>Экспериментальная функция:</strong> качество классификации зависит от полноты
                        примечаний и переписки в карточках amoCRM, поэтому формулировки и распределение по корзинам
                        носят аналитический характер и могут требовать ручной проверки.
                    </span>
                </div>
                <p class="feature-lead">
                    Вкладка <strong>«ИИ-Отчёты»</strong> позволяет одним проходом проанализировать весь активный
                    портфель сделок менеджера (даже если вы не проставляете статусы вручную) и разложить его на
                    4 корзины: <em>Отказ до демо</em>, <em>Отказ после демо / КП</em>, <em>В активной работе</em> и <em>Действующие</em>.
                </p>
                <div class="help-logic">
                    <div class="help-logic-block">
                        <h4>Три готовых отчёта на одном кэше</h4>
                        <ul>
                            <li><strong>Причины отказов:</strong> группирует отказы по 10 B2B-причинам (раздельно до демонстрации и после демонстрации / КП) с фильтром по воронкам и списком компаний по клику на любую причину.</li>
                            <li><strong>Карта конкурентов:</strong> автоматически вытаскивает упоминания конкурирующего ПО (AutoCAD, Компас-3D, КонсультантПлюс, Гарант, Revit и др.) без повторных запросов к ИИ и показывает компании по клику.</li>
                            <li><strong>Аудит зависших сделок:</strong> список рабочих диалогов (<em>«В активной работе»</em>) с поиском по сути ситуации, фильтром по воронке и кнопкой <code>↻</code> для точечного пересчёта одной сделки.</li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Как запускать и экономить токены</h4>
                        <ul>
                            <li><strong>Пакетный разбор с паузой:</strong> сделки обрабатываются пачками по 10 штук и сразу сохраняются в локальный кэш — процесс можно поставить на <strong>«Паузу»</strong> в любой момент и продолжить позже с места остановки.</li>
                            <li><strong>Работает через выбранного ИИ-провайдера:</strong> поддерживает бесплатный <strong>Google AI (через вкладку браузера)</strong> и <strong>GigaChat</strong>, а также выгрузку любого отчёта в Excel (<code>.xlsx</code>).</li>
                        </ul>
                    </div>
                </div>
            `;
        }
    },
    {
        id: 'call-transcribe',
        navLabel: 'Расшифровка звонков',
        pageTitle: 'ИИ-расшифровка аудиозаписей звонков (Sipuni)',
        icon: 'statusNew',
        buildContent: (card) => {
            card.innerHTML = `
                <p class="feature-lead" style="margin-top: 0;">
                    Позволяет получить краткую текстовую выжимку телефонного разговора прямо в ленте сделки
                    amoCRM (<code>/leads/detail</code>) без ручного прослушивания записи.
                </p>
                <div class="feature-onboarding-box">
                    <div class="feature-onboarding-title">
                        ${getIcon('info', 15)} Подготовка перед первым запуском
                    </div>
                    <ol class="help-instructions feature-onboarding-list">
                        <li>
                            <strong>Откройте вкладку поиска Google:</strong> в том же браузере откройте страницу
                            поиска Google с активным режимом ИИ (AI Mode) и убедитесь, что вы авторизованы в аккаунте Google.
                        </li>
                        <li>
                            <strong>Не закрывайте вкладку:</strong> она может работать в фоне или под окном amoCRM —
                            расширение само разбудит и обновит её при запуске расшифровки.
                        </li>
                    </ol>
                </div>

                <h4 class="feature-subheading">Как расшифровать звонок</h4>
                <ol class="help-instructions">
                    <li>
                        Откройте карточку сделки в amoCRM и найдите нужный разговор с записью Sipuni в ленте событий.
                    </li>
                    <li>
                        Нажмите кнопку <strong>«ИИ расшифровка»</strong> справа от ссылки <em>«Скачать»</em> — на кнопке
                        будет отображаться текущий этап (загрузка MP3, отправка, ожидание ответа).
                    </li>
                    <li>
                        Прямо под блоком звонка развернётся редактируемая карточка с готовым текстом. При необходимости
                        поправьте формулировки и нажмите <strong>«Копировать»</strong> — текст попадёт в буфер обмена,
                        а карточка расшифровки автоматически свернётся.
                    </li>
                </ol>
                <div class="feature-callout feature-callout--info">
                    ${getIcon('statusNew', 16)}
                    <span>
                        Повторное нажатие на <strong>«ИИ расшифровка»</strong> у уже разобранного звонка мгновенно
                        открывает сохранённый текст из кэша текущей сессии без повторного запроса.
                    </span>
                </div>
            `;
        }
    },
    {
        id: 'kodeks',
        navLabel: 'Кодекс и реестры',
        pageTitle: 'Мониторинг Кодекс и проверка реестров (СРО, ФСА)',
        icon: 'search',
        buildContent: (card) => {
            card.innerHTML = `
                <p class="feature-lead" style="margin-top: 0;">
                    В правой колонке карточки сделки (<strong>«Виджеты»</strong>) расширение автоматически формирует
                    единую стопку карточек по ИНН компании: <strong>Кодекс (ТЭ)</strong>, <strong>СРО НОСТРОЙ</strong>,
                    <strong>СРО НОПРИЗ</strong> и <strong>Росаккредитация (ФСА)</strong>.
                </p>
                <div class="help-logic">
                    <div class="help-logic-block">
                        <h4>Карточки в правой панели «Виджеты»</h4>
                        <ul>
                            <li><strong>Кодекс (ТЭ и NormaCS):</strong> показывает статус закрепления (<em>Свободен</em>, <em>Наш клиент</em>, <em>В стоп-листе</em>, <em>Занят</em>), дилера, срок брони и кнопку ручной проверки <code>↻</code>. Если сессия на <code>search.kodeks.ru</code> истекла, расширение само откроет страницу авторизации.</li>
                            <li><strong>СРО НОСТРОЙ и СРО НОПРИЗ:</strong> автоматически проверяют членство в СРО строителей, проектировщиков и изыскателей (кэш 7 дней). Показывают статус (<em>Действующий член СРО</em> / <em>Исключён</em> с датой исключения), а название СРО, дату вступления и руководителя можно раскрыть по кнопке <strong>«Подробнее ▾»</strong>.</li>
                            <li><strong>Росаккредитация (ФСА):</strong> проверяет наличие аккредитованной испытательной лаборатории (ИЛ) или органа по сертификации (ОС), номер аттестата и область аккредитации — ключевой маркер для продажи «Техэксперт».</li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Вкладка «Мониторинг» и фоновый обход Кодекс</h4>
                        <ul>
                            <li><strong>В списках (/todo и /leads/list):</strong> у проверенных в Кодексе компаний выводится компактный цветной щит с подсказкой при наведении и переходом на портал по клику.</li>
                            <li><strong>Фоновая очередь в Service Worker:</strong> массовая проверка запускается в фоне — вкладку «Мониторинг» можно закрыть сразу после старта, а прогресс и кнопка «Стоп» отображаются в нижней панели уведомлений в amoCRM.</li>
                            <li><strong>Ежедневный автообход по расписанию:</strong> в шапке «Мониторинга» задаётся точное время запуска (по умолчанию <code>13:05</code>) — расширение раз в день тихо проверяет новые компании и компании с истёкшей датой <code>till</code>.</li>
                            <li><strong>Радар Кодекс (горизонт 7 дней):</strong> при наличии компаний, бронь или стоп-лист которых истекает в ближайшие 7 дней, сверху боковой панели появляется плашка с быстрым переходом к списку в «Мониторинге».</li>
                        </ul>
                    </div>
                </div>
            `;
        }
    },
    {
        id: 'sync',
        navLabel: 'Синхронизация и БД',
        pageTitle: 'Правила синхронизации и жизненный цикл сделок',
        icon: 'cloud',
        buildContent: (card) => {
            card.innerHTML = `
                <div class="help-logic">
                    <div class="help-logic-block">
                        <h4>Как формируется и обновляется база при синхронизации</h4>
                        <ul>
                            <li>
                                <strong>1. Сделки ответственного и автообновление карточки:</strong> загружаются все активные сделки из amoCRM,
                                где вы назначены ответственным, а при открытии карточки сделки её название, воронка и реквизиты компании дополнительно обновляются в фоне.
                            </li>
                            <li>
                                <strong>2. Сделки по вашим открытым задачам:</strong> если на вас поставлена
                                незавершённая задача по сделке другого менеджера, эта сделка также автоматически
                                подтягивается в базу как активная.
                            </li>
                            <li>
                                <strong>3. Сохранение ручных (бывших Wild) сделок:</strong> если вы вручную присвоили
                                статус сделке коллеги, при следующей синхронизации расширение проверяет её состояние в amoCRM.
                                Пока сделка находится на рабочем этапе в CRM — она <strong>остаётся активной</strong>.
                            </li>
                            <li>
                                <strong>4. Пометка неактивных (isInactive):</strong> если сделка из вашей базы перешла
                                в закрытый этап в amoCRM («Успешно реализовано» или «Закрыто и не реализовано») либо
                                была удалена, она помечается как <strong>неактивная</strong>. Неактивные сделки скрываются
                                из боковой панели, графиков и очереди Кодекса, но остаются доступными в таблице
                                <em>Аналитики</em> по галочке <strong>«Показать неактивных»</strong>.
                            </li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Хранение, бэкапы и обслуживание базы</h4>
                        <ul>
                            <li>
                                Вся база клиентов и кэш проверок реестров хранятся локально в браузере
                                (<code>chrome.storage.local</code>, лимит 10 МБ).
                            </li>
                            <li>
                                Для очистки устаревших данных в разделе <em>«Настройки → Система и отладка»</em>
                                доступны кнопки удаления неактивных сделок и очистки лишних ИНН Кодекса, по которым
                                больше нет активных сделок.
                            </li>
                            <li>
                                Для переноса на другой компьютер или резервного копирования используйте
                                Яндекс.Диск или Экспорт JSON в разделе <em>«Настройки → Синхронизация и бэкапы»</em>.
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
