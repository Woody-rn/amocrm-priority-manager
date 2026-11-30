import type { ClientStatus, StatusConfig } from '../../shared/types';
import { GROUP_LABELS, GROUP_ORDER, STATUS_ORDER } from '../../shared/statuses';
import { getIcon, getStatusBadge } from '../../shared/icons';

function createAccordionSection(
    title: string,
    subtitle: string,
    iconName: Parameters<typeof getIcon>[0],
    contentBuilder: (body: HTMLElement) => void,
    defaultOpen: boolean = false
): HTMLDetailsElement {
    const details = document.createElement('details');
    details.className = 'feature-accordion-item';
    if (defaultOpen) {
        details.open = true;
    }

    const summary = document.createElement('summary');
    summary.className = 'feature-accordion-summary';
    summary.innerHTML = `
        <div class="feature-accordion-summary__left">
            <span class="feature-accordion-icon">${getIcon(iconName, 18)}</span>
            <div class="feature-accordion-titles">
                <span class="feature-accordion-title">${title}</span>
                <span class="feature-accordion-subtitle">${subtitle}</span>
            </div>
        </div>
        <span class="feature-accordion-chevron">${getIcon('chevronDown', 16)}</span>
    `;

    const body = document.createElement('div');
    body.className = 'feature-accordion-body';
    contentBuilder(body);

    details.appendChild(summary);
    details.appendChild(body);
    return details;
}

export function renderFeatures(
    container: HTMLElement,
    statusConfig: Record<ClientStatus, StatusConfig>
): void {
    container.innerHTML = '';

    const accordion = document.createElement('div');
    accordion.className = 'features-accordion';

    // ==== 1. ЧТО ЭТО? ====
    accordion.appendChild(
        createAccordionSection(
            'Что это и зачем нужно?',
            'Кратко о назначении расширения и системе статусов',
            'info',
            (body) => {
                body.innerHTML = `
                    <p class="feature-lead">
                        <strong>AMO CRM Priority Manager</strong> — инструмент для быстрой маркировки сделок,
                        по которым у менеджера запланированы задачи в amoCRM.
                    </p>
                    <p class="feature-text">
                        Каждой сделке присваивается визуальный статус, который с первого взгляда показывает
                        <strong>отношение клиента к продукту и реальный приоритет работы</strong>: кто готов к покупке,
                        кто использует ПО конкурентов, а на кого не стоит тратить время.
                    </p>
                    <div class="feature-callout feature-callout--info">
                        ${getIcon('statusNew', 16)}
                        <span>
                            Цветовая подсветка строк и бейджи работают в списке задач (<code>/todo</code>),
                            в общем списке сделок и внутри карточки клиента. Полный перечень значений
                            смотрите в разделе <strong>«Справочник статусов»</strong> ниже.
                        </span>
                    </div>
                `;
            },
            true
        )
    );

    // ==== 2. КАК ПОЛЬЗОВАТЬСЯ? ====
    accordion.appendChild(
        createAccordionSection(
            'Как пользоваться?',
            'Первичная настройка базы и ежедневный сценарий работы',
            'panel',
            (body) => {
                body.innerHTML = `
                    <div class="feature-onboarding-box">
                        <div class="feature-onboarding-title">
                            ${getIcon('statusHot', 15)} Первый запуск: наполнение и обогащение базы (2 шага)
                        </div>
                        <ol class="help-instructions feature-onboarding-list">
                            <li>
                                <strong>Шаг 1. Соберите сделки из раздела «Задачи» (<code>/todo</code>):</strong>
                                откройте задачи в amoCRM и пройдитесь по страницам списка — расширение
                                автоматически создаст локальную базу и добавит в неё все ваши активные сделки.
                            </li>
                            <li>
                                <strong>Шаг 2. Обогатите данные через «Все продажи»:</strong>
                                перейдите в раздел <em>«Сделки» → «Все продажи»</em>, отфильтруйте сделки
                                по себе (ответственному) и пролистайте страницы. Расширение подтянет
                                точное название компании, ссылку на её карточку и ИНН для уже собранных сделок.
                            </li>
                        </ol>
                    </div>

                    <h4 class="feature-subheading">Ежедневная работа</h4>
                    <ol class="help-instructions">
                        <li>
                            <strong>Выбор статуса сделки:</strong> наведите курсор на название сделки в списке
                            или карточке — появится панель быстрого выбора статуса.
                        </li>
                        <li>
                            <strong>Боковая панель (кнопка «Панель» справа):</strong> поиск по клиентам,
                            фильтрация по статусам, статистика по воронке и рекомендации ИИ.
                        </li>
                        <li>
                            <strong>Меню расширения (иконка в панели браузера):</strong> быстрый фильтр отображения
                            бейджей без изменения базы (режим фокуса), группировка задач по датам на <code>/todo</code>
                            и переход в настройки.
                        </li>
                        <li>
                            <strong>Удаление сделки из базы:</strong> в боковой панели зажмите и удерживайте
                            карточку клиента левой кнопкой мыши (около 1.2 сек.) до заполнения красного индикатора.
                        </li>
                    </ol>
                `;
            },
            true
        )
    );

    // ==== 3. СПРАВОЧНИК СТАТУСОВ ====
    accordion.appendChild(
        createAccordionSection(
            'Справочник статусов',
            'Расшифровка всех категорий и цветовых индикаторов',
            'statusActive',
            (body) => {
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
                    body.appendChild(groupEl);
                });

                // Системные статусы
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
                body.appendChild(sysGroup);
            },
            false
        )
    );

    // ==== 4. ЛОГИКА СИНХРОНИЗАЦИИ И ХРАНЕНИЯ ====
    accordion.appendChild(
        createAccordionSection(
            'Логика синхронизации и хранение данных',
            'Как обновляются сделки на разных страницах и где хранится база',
            'cloud',
            (body) => {
                body.innerHTML = `
                    <div class="help-logic">
                        <div class="help-logic-block">
                            <h4>При открытии раздела «Задачи» (<code>/todo</code>)</h4>
                            <ul>
                                <li>Новая сделка автоматически добавляется в локальную БД со статусом <strong>«Новый»</strong>.</li>
                                <li>Если сделка уже есть в БД — обновляются метаданные задачи, а присвоенный ранее статус сохраняется.</li>
                                <li>Каждая сделка привязывается к своему уникальному номеру (ID) в amoCRM — поэтому,
                                    если у компании появится повторная сделка с таким же названием, её статус не перезапишет старую.
                                </li>
                            </ul>
                        </div>
                        <div class="help-logic-block">
                            <h4>В списке сделок («Все продажи») и карточке сделки (<code>/leads/detail</code>)</h4>
                            <ul>
                                <li>Сделка из базы подсвечивается вашим цветом и отображает актуальный бейдж статуса.</li>
                                <li>При просмотре списка «Все продажи» расширение автоматически обогащает карточки в БД недостающими данными о компании (название, ссылка, ИНН).</li>
                                <li>Смена статуса в любом месте мгновенно синхронизируется между всеми вкладками amoCRM.</li>
                            </ul>
                        </div>
                        <div class="help-logic-block">
                            <h4>Где хранятся данные и как не потерять базу</h4>
                            <ul>
                                <li>Вся база клиентов хранится локально в хранилище вашего браузера (<code>chrome.storage.local</code>).</li>
                                <li>Для переноса на другой компьютер или защиты от переустановки браузера подключите Яндекс. Диск или используйте Экспорт JSON на вкладке «Настройки».</li>
                            </ul>
                        </div>
                    </div>
                `;
            },
            false
        )
    );

    // ==== 5. ПЕРСОНАЛИЗАЦИЯ И ВНЕШНИЙ ВИД ====
    accordion.appendChild(
        createAccordionSection(
            'Персонализация и внешний вид',
            'Свои палитры, контрастность текста и прозрачность заливки',
            'settings',
            (body) => {
                body.innerHTML = `
                    <ul class="help-instructions">
                        <li>
                            На вкладке «Настройки» можно скрыть неиспользуемые статусы — они пропадут
                            из меню быстрого выбора и графиков аналитики.
                        </li>
                        <li>
                            Кликните по любому бейджу статуса в настройках, чтобы задать собственный оттенок,
                            либо выберите один из 4 готовых наборов (включая «Colorblind-safe»).
                        </li>
                        <li>
                            Расширение само подбирает цвет текста и иконок на бейджах, чтобы они оставались
                            читаемыми на любом фоне и в тёмной теме.
                        </li>
                        <li>
                            Ползунок прозрачности (0%–40%) позволяет настроить яркость подсветки строк
                            в amoCRM под ваш монитор.
                        </li>
                    </ul>
                `;
            },
            false
        )
    );

    container.appendChild(accordion);
}
