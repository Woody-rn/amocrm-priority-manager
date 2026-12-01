import { SELECTORS } from '../../shared/constants';

export function renderIntegration(container: HTMLElement): void {
    container.innerHTML = '';

    // ==== 1. СИНХРОНИЗАЦИЯ ДАННЫХ (API v4) ====
    const apiSection = document.createElement('section');
    apiSection.className = 'help-section';
    apiSection.innerHTML = `
        <h2>Синхронизация данных (amoCRM REST API v4)</h2>
        <p class="help-tech-intro">
            Сбор и обогащение базы выполняются напрямую через внутренний API amoCRM из контекста авторизованной вкладки (<code>src/shared/amo-api.service.ts</code>), независимо от настроек колонок в таблицах.
        </p>

        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-header">GET /api/v4/account и /api/v4/leads/pipelines</div>
                <div class="help-tech-desc">
                    Определение <code>current_user_id</code> текущего менеджера и загрузка справочника воронок и этапов для формирования поля <code>directionAndFunnel</code>.
                </div>
            </div>

            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-header">GET /api/v4/leads?filter[responsible_user_id][]=...&with=companies&limit=250</div>
                <div class="help-tech-desc">
                    Пакетная выгрузка всех активных сделок ответственного (исключая закрытые статусы <code>142</code> и <code>143</code>) с паузой 250 мс между страницами и блокировкой <code>amoSyncLockUntil</code> от одновременного запуска в нескольких вкладках.
                </div>
            </div>

            <div class="help-tech-item help-tech-item--warning">
                <div class="help-tech-header">GET /api/v4/companies?filter[id][]=...&limit=250</div>
                <div class="help-tech-desc">
                    Пакетная загрузка карточек привязанных компаний для получения точного юридического названия (<code>originalCompanyName</code>), ссылки (<code>companyUrl</code>) и ИНН из поля <code>field_id: 1699317</code> (<code>originalCompanyINN</code>).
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
            DOM-экстракторы используются только для поиска элементов на экране, отрисовки бейджей (<code>Highlighter</code>) и привязки панели быстрого выбора статуса (<code>QuickPanel</code>).
        </p>

        <div class="help-tech-item help-tech-item--success">
            <div class="help-tech-header">/todo и /leads/list/* — Списки задач и сделок</div>
            <div class="help-tech-desc">
                <strong>Селектор:</strong> <code class="help-tech-code">${SELECTORS.todo}</code><br>
                <code>leadId</code> извлекается из атрибута <code>href</code>. На <code>/todo</code> сделки вне БД подсвечиваются как <strong>Новый</strong>, на <code>/leads/list</code> — как <strong>Wild</strong>.
            </div>
        </div>

        <div class="help-tech-item help-tech-item--info">
            <div class="help-tech-header">/leads/detail/* — Карточка сделки</div>
            <div class="help-tech-desc">
                <strong>Селектор:</strong> <code class="help-tech-code">${SELECTORS.leadsDetail}</code><br>
                <code>leadId</code> извлекается из тега <code>span.tag[title^="#"]</code> или URL страницы. Активирует боковую панель ИИ-анализа (<code>AiPanel</code>).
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
                    <strong>Определение статуса сделки:</strong> поиск в локальной БД идёт <strong>строго по уникальному <code>leadId</code></strong>.
                </div>
            </div>
            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-desc">
                    <strong>Подсчёт других сделок компании (бейдж <code>+N</code>):</strong> сделки группируются по компании по следующему приоритету: <strong>1) ИНН</strong> (<code>originalCompanyINN</code>) → <strong>2) точное название компании из CRM</strong> (<code>originalCompanyName</code>) → <strong>3) очищенное название из заголовка сделки</strong> (<code>parserCompanyName</code>, если компания не привязана). Учитываются только сделки с другим продуктом/воронкой.
                </div>
            </div>
        </div>
    `;
    container.appendChild(identitySection);


    // ==== 4. МЕХАНИЗМ ОТСЛЕЖИВАНИЯ SPA-ПЕРЕХОДОВ ====
    const lifecycleSection = document.createElement('section');
    lifecycleSection.className = 'help-section';
    lifecycleSection.innerHTML = `
        <h2>Отслеживание SPA-навигации</h2>
        <div class="help-logic">
            <div class="help-logic-block">
                <ol class="help-tech-list-ul">
                    <li><strong>chrome.webNavigation</strong> (<code>background.ts</code>) — перехватывает <code>pushState/replaceState</code> и отправляет <code>urlChanged</code> в content script.</li>
                    <li><strong>Спиннер #page_change_progress</strong> — отслеживает окончание загрузки страницы по классу <code>stopped</code> и запускает <code>refresh()</code>.</li>
                    <li><strong>MutationObserver</strong> — страхует появление новых строк таблицы или модального окна карточки сделки (<code>textarea#person_n</code>).</li>
                </ol>
            </div>
        </div>
    `;
    container.appendChild(lifecycleSection);
}