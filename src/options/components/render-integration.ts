import { SELECTORS } from '../../shared/constants';

export function renderIntegration(container: HTMLElement): void {
    container.innerHTML = '';

    // ==== 1. СИНХРОНИЗАЦИЯ ДАННЫХ (API v4) ====
    const apiSection = document.createElement('section');
    apiSection.className = 'help-section';
    apiSection.innerHTML = `
        <h2>Синхронизация данных (amoCRM REST API v4)</h2>
        <p class="help-tech-intro">
            Сбор и актуализация базы выполняются напрямую через внутренний API amoCRM из контекста авторизованной вкладки (<code>src/shared/amo-api.service.ts</code>) с блокировкой <code>amoSyncLockUntil</code> от одновременного запуска в нескольких вкладках.
        </p>

        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-header">1. GET /api/v4/account и /api/v4/leads/pipelines</div>
                <div class="help-tech-desc">
                    Определение <code>current_user_id</code> текущего менеджера и загрузка справочника воронок и этапов для формирования поля <code>directionAndFunnel</code>.
                </div>
            </div>

            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-header">2. GET /api/v4/leads?filter[responsible_user_id][]=...&with=companies&limit=250</div>
                <div class="help-tech-desc">
                    Пакетная выгрузка всех активных сделок ответственного (исключая закрытые статусы <code>142</code> и <code>143</code>) с паузой 250 мс между страницами.
                </div>
            </div>

            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-header">3. GET /api/v4/tasks?filter[responsible_user_id][]=...&filter[entity_type]=leads&filter[is_completed]=0</div>
                <div class="help-tech-desc">
                    Поиск всех незавершённых задач текущего менеджера для автоматического подхвата сделок коллег, в которых менеджер участвует как исполнитель задачи.
                </div>
            </div>

            <div class="help-tech-item help-tech-item--warning">
                <div class="help-tech-header">4. GET /api/v4/leads?filter[id][]=... и контроль неактивных (isInactive)</div>
                <div class="help-tech-desc">
                    Пакетная верификация сделок из задач и существующей локальной БД (включая бывшие <code>Wild</code>-сделки). Если сделка в amoCRM всё ещё на рабочем этапе — она остаётся активной и обновляется; если перешла в закрытый статус (<code>142</code>/<code>143</code>) или удалена — получает флаг <code>isInactive: true</code>.
                </div>
            </div>

            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-header">5. GET /api/v4/companies?filter[id][]=...&limit=250</div>
                <div class="help-tech-desc">
                    Пакетная загрузка карточек привязанных компаний для получения точного юридического названия (<code>originalCompanyName</code>), ссылки (<code>companyUrl</code>) и ИНН из поля <code>field_id: 1699317</code> (<code>originalCompanyINN</code>).
                </div>
            </div>
            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-header">6. GET /api/v4/leads/{id}?with=companies — Точечное обновление карточки</div>
                <div class="help-tech-desc">
                    При открытии карточки сделки (<code>/leads/detail</code>), если она уже есть в вашей локальной БД, расширение в фоне запрашивает её актуальное название, этап воронки и реквизиты компании (с защитой от повторных запросов чаще раза в 15 секунд).
                </div>
            </div>

        </div>
    `;
    container.appendChild(apiSection);

    // ==== 2. КАРТА DOM-ПОДСВЕТКИ ====
    const pagesSection = document.createElement('section');
    pagesSection.className = 'help-section';
    pagesSection.innerHTML = `
        <h2>Карта DOM-подсветки страниц</h2>
        <p class="help-tech-intro">
            DOM-экстракторы используются для поиска элементов на экране, отрисовки бейджей (<code>Highlighter</code>) и привязки панели быстрого выбора статуса (<code>QuickPanel</code>).
        </p>

        <div class="help-tech-item help-tech-item--success">
            <div class="help-tech-header">/todo и /leads/list/* — Списки задач и сделок</div>
            <div class="help-tech-desc">
                <strong>Селектор:</strong> <code class="help-tech-code">${SELECTORS.todo}</code><br>
                <code>leadId</code> извлекается из атрибута <code>href</code>. На <code>/todo</code> сделки вне БД подсвечиваются как <strong>Новый</strong>, на <code>/leads/list</code> — как <strong>Wild</strong>. Рядом с проверенными по ИНН компаниями выводится компактный щит статуса Кодекс.
            </div>
        </div>

        <div class="help-tech-item help-tech-item--info">
            <div class="help-tech-header">/leads/detail/* — Карточка сделки</div>
            <div class="help-tech-desc">
                <strong>Селектор:</strong> <code class="help-tech-code">${SELECTORS.leadsDetail}</code><br>
                <code>leadId</code> извлекается из тега <code>span.tag[title^="#"]</code> или URL страницы. Активирует боковую панель ИИ-анализа (<code>AiPanel</code>) и блок точечной проверки ИНН в системе Кодекс.
            </div>
        </div>
    `;
    container.appendChild(pagesSection);

    // ==== 3. ИДЕНТИФИКАЦИЯ И СВЯЗЫВАНИЕ СДЕЛОК ====
    const identitySection = document.createElement('section');
    identitySection.className = 'help-section';
    identitySection.innerHTML = `
        <h2>Идентификация и связывание сделок</h2>
        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-desc">
                    <strong>Определение статуса сделки:</strong> поиск в локальной БД идёт <strong>строго по уникальному <code>leadId</code></strong> (учитываются только активные сделки с <code>!isInactive</code>).
                </div>
            </div>
            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-desc">
                    <strong>Подсчёт других сделок компании (бейдж <code>+N</code>):</strong> сделки группируются по компании по приоритету: <strong>1) ИНН</strong> (<code>originalCompanyINN</code>) → <strong>2) точное название компании из CRM</strong> (<code>originalCompanyName</code>) → <strong>3) очищенное название из заголовка сделки</strong> (<code>parserCompanyName</code>). Учитываются только активные сделки с другим продуктом/воронкой.
                </div>
            </div>
        </div>
    `;
    container.appendChild(identitySection);

    // ==== 4. SERVICE WORKER И ВНЕШНИЕ API ====
    const bgSection = document.createElement('section');
    bgSection.className = 'help-section';
    bgSection.innerHTML = `
        <h2>Фоновый Service Worker и внешние интеграции</h2>
        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--purple">
                <div class="help-tech-header">GigaChat API (src/background/handlers/ai-chat.handler.ts)</div>
                <div class="help-tech-desc">
                    Обмен <code>Authorization key</code> на временный OAuth-токен (<code>ngw.devices.sberbank.ru:9443/api/v2/oauth</code>) с кэшированием на 29 минут и отправка запросов в <code>api.giga.chat/v1/chat/completions</code> в обход CORS страницы amoCRM.
                </div>
            </div>
            <div class="help-tech-item help-tech-item--warning">
                <div class="help-tech-header">Мониторинг Кодекс (src/background/handlers/kodeks.handler.ts)</div>
                <div class="help-tech-desc">
                    Фоновые запросы к <code>https://kodeks.ru;</code> с <code>credentials: 'include'</code>, разбор JSON-структуры <code>full_info</code> (ТЭ, NormaCS, стоп-лист, дилер и дата <code>till</code>) и выполнение массовой очереди проверок в Service Worker (<code>kodeksBatchState</code>) независимо от открытых вкладок.
                </div>
            </div>
        </div>
    `;
    container.appendChild(bgSection);

    // ==== 5. МЕХАНИЗМ ОТСЛЕЖИВАНИЯ SPA-ПЕРЕХОДОВ ====
    const lifecycleSection = document.createElement('section');
    lifecycleSection.className = 'help-section';
    lifecycleSection.innerHTML = `
        <h2>Отслеживание SPA-навигации</h2>
        <div class="help-logic">
            <div class="help-logic-block">
                <ol class="help-tech-list-ul">
                    <li><strong>chrome.webNavigation</strong> (<code>src/background/index.ts</code>) — перехватывает <code>pushState/replaceState</code> и отправляет <code>urlChanged</code> в content script.</li>
                    <li><strong>Спиннер #page_change_progress</strong> — отслеживает окончание загрузки страницы по классу <code>stopped</code> и запускает <code>refresh()</code>.</li>
                    <li><strong>MutationObserver</strong> — страхует появление новых строк таблицы или модального окна карточки сделки (<code>textarea#person_n</code>).</li>
                </ol>
            </div>
        </div>
    `;
    container.appendChild(lifecycleSection);
}