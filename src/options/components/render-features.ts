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
                    быстрой маркировки, ИИ-анализа сделок и мониторинга закрепления клиентов в amoCRM.
                </p>
                <p class="feature-text">
                    Каждой сделке присваивается цветной статус, который с первого взгляда показывает
                    <strong>отношение клиента к продукту и реальный приоритет работы</strong>: кто готов к покупке,
                    кто использует ПО конкурентов, а на кого не стоит тратить время.
                </p>
                <div class="feature-callout feature-callout--info">
                    ${getIcon('statusNew', 16)}
                    <span>
                        Цветовая подсветка строк, бейджи статусов и индикаторы Кодекса работают в списке задач
                        (<code>/todo</code>), в общем списке сделок (<code>/leads/list</code>) и внутри карточки клиента.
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
                            amoCRM — расширение само соберёт в локальную базу все ваши активные сделки и сделки
                            по вашим открытым задачам вместе с воронками, названиями компаний, ссылками и ИНН.
                        </li>
                        <li>
                            <strong>Ручное и фоновое обновление:</strong> периодичность автосинхронизации
                            задаётся на вкладке <em>«Настройки»</em> (по умолчанию — раз в 12 часов), а обновить
                            базу мгновенно можно кнопкой <strong>«Синхронизировать»</strong> в боковой панели.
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
                        поправьте формулировки и нажмите <strong>«Копировать»</strong>, чтобы вставить итог в примечание
                        или результат задачи.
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
        navLabel: 'Мониторинг Кодекс',
        pageTitle: 'Мониторинг закрепления клиентов (ТЭ и NormaCS)',
        icon: 'search',
        buildContent: (card) => {
            card.innerHTML = `
                <p class="feature-lead" style="margin-top: 0;">
                    Расширение проверяет закрепление компаний по ИНН на портале <code>search.kodeks.ru</code>
                    (по системам <strong>ТЭ</strong> и <strong>NormaCS</strong>, включая статус <strong>«В стоп-листе»</strong>),
                    используя вашу текущую авторизацию в браузере.
                </p>
                <div class="help-logic">
                    <div class="help-logic-block">
                        <h4>Индикаторы в интерфейсе amoCRM</h4>
                        <ul>
                            <li><strong>В карточке сделки:</strong> рядом со статусом отображается кнопка <code>🔍 Кодекс</code> (если ИНН ещё не проверялся) или компактный цветной бейдж результата (<em>Свободен</em>, <em>Занят (Норма) до ДД.ММ.ГГ</em>, <em>Стоп-лист до ДД.ММ.ГГ</em>, <em>Наш клиент</em>) с кнопкой принудительной перепроверки <code>↻</code>. Полное имя дилера и исходный текст портала доступны при наведении курсора.</li>
                            <li><strong>В списках (/todo и /leads/list):</strong> у проверенных компаний выводится компактный цветной щит (на <code>/todo</code> — в ровный столбик у правого края ячейки) с подсказкой при наведении и переходом на портал по клику. Отображение на <code>/todo</code> можно быстро переключать в меню расширения.</li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Вкладка «Мониторинг» и фоновый обход</h4>
                        <ul>
                            <li><strong>Фоновая очередь в Service Worker:</strong> массовая проверка запускается в фоновом скрипте — вкладку «Мониторинг» можно закрыть сразу после старта, а прогресс и кнопка «Стоп» отображаются в общей нижней панели уведомлений в amoCRM.</li>
                            <li><strong>Умный пропуск и перепроверка фильтра:</strong> компании, закреплённые за вами, а также компании с неистёкшей датой (<code>till</code>) пропускаются при обычной проверке <strong>«Проверить (N)»</strong>, а для принудительного обновления выбранного списка доступна кнопка <strong>«Перепроверить фильтр»</strong>.</li>
                            <li><strong>Ежедневный автообход:</strong> при включённой опции «Автопроверка 1 раз в день» расширение раз в 24 часа тихо проверяет в фоне новые и просроченные ИНН с паузой 500 мс между запросами.</li>
                            <li><strong>Радар Кодекс (горизонт 7 дней):</strong> при наличии компаний в стоп-листе, у конкурентов или на вашей брони, срок действия которых (<code>till</code>) истекает в ближайшие 7 дней, сверху боковой панели появляется плашка с быстрым переходом к отсортированному списку в «Мониторинге».</li>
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
                                где вы назначены ответственным, а при открытии карточки сделки из вашей базы её название, воронка и реквизиты компании дополнительно обновляются в фоне.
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
                                <em>Аналитики</em> по галочке <strong>«Показать неактивных»</strong> (отображаются только закрытые/архивные сделки).

                            </li>
                        </ul>
                    </div>
                    <div class="help-logic-block">
                        <h4>Хранение, бэкапы и обслуживание базы</h4>
                        <ul>
                            <li>
                                Вся база клиентов и реестр проверок Кодекса хранятся локально в браузере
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
