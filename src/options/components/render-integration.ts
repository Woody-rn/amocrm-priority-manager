import { SELECTORS } from '../../shared/constants';

const t = (key: string) => chrome.i18n.getMessage(key);

export function renderIntegration(container: HTMLElement): void {
    container.innerHTML = '';

    // ====1. КАРТА СТРАНИЦ=====================================
    const pagesSection = document.createElement('section');
    pagesSection.className = 'help-section';

    pagesSection.innerHTML = `
        <h2>${t('integrationPagesTitle')}</h2>
        <p class="help-tech-intro">${t('integrationPagesIntro')}</p>

        <div class="help-tech-item help-tech-item--success">
            <div class="help-tech-header">${t('integrationPageTodo')}</div>
            <div class="help-tech-desc">
                ${t('integrationPageTodoDesc')}
                <br><br>
                <strong>Селектор:</strong>
                <code class="help-tech-code">${SELECTORS.todo}</code>
                <br>
                <span class="help-tech-small-text">
                    ${t('integrationSelectorTodoDesc')}
                </span>
                <br><br>
                <strong>Что парсим:</strong> name, leadId, parserCompanyName, directionAndFunnel
            </div>
        </div>

        <div class="help-tech-item help-tech-item--info">
            <div class="help-tech-header">${t('integrationPageDetail')}</div>
            <div class="help-tech-desc">
                ${t('integrationPageDetailDesc')}
                <br><br>
                <strong>Селектор:</strong>
                <code class="help-tech-code">${SELECTORS.leadsDetail}</code>
                <br>
                <span class="help-tech-small-text">
                    ${t('integrationSelectorDetailDesc')}
                </span>
                <br><br>
                <strong>Что парсим:</strong> name, leadId (из span.tag), originalCompanyName, originalCompanyINN
            </div>
        </div>

        <div class="help-tech-item help-tech-item--warning">
            <div class="help-tech-header">${t('integrationPageLeadsList')}</div>
            <div class="help-tech-desc">
                ${t('integrationPageLeadsListDesc')}
                <br><br>
                <strong>Селектор:</strong>
                <code class="help-tech-code">${SELECTORS.leadsList}</code>
                <br>
                <span class="help-tech-small-text">
                    ${t('integrationSelectorTodoDesc')}
                </span>
                <br><br>
                <strong>Что парсим:</strong> только обогащение (originalCompanyName, originalCompanyINN) для существующих сделок. Новые сделки не создаются.
            </div>
        </div>

        <div class="help-tech-note">
            <strong>${t('integrationLeadIdNote')}</strong>
        </div>
    `;
    container.appendChild(pagesSection);

    // ====1.5. ИДЕНТИФИКАЦИЯ И СВЯЗЫВАНИЕ СДЕЛОК==============
    const identitySection = document.createElement('section');
    identitySection.className = 'help-section';

    identitySection.innerHTML = `
        <h2>${t('integrationIdentityTitle')}</h2>
        <p class="help-tech-intro">${t('integrationIdentityDesc')}</p>
        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-desc">${t('integrationIdentityLead')}</div>
            </div>
            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-desc">${t('integrationIdentityCompany')}</div>
            </div>
        </div>
    `;
    container.appendChild(identitySection);


    // ====2. ТРЕБОВАНИЯ К НАСТРОЙКЕ AMOCRM====================
    const requirementsSection = document.createElement('section');
    requirementsSection.className = 'help-section';

    requirementsSection.innerHTML = `
        <h2>${t('integrationRequirementsTitle')}</h2>
        <p class="help-tech-intro">${t('integrationRequirementsIntro')}</p>

        <div class="help-tech-item help-tech-item--success">
            <div class="help-tech-header">${t('integrationReqTodoTitle')}</div>
            <div class="help-tech-desc">
                <ul class="help-tech-list-ul">
                    <li>${t('integrationReqTodoObject')}</li>
                    <li>${t('integrationReqTodoFunnel')}</li>
                </ul>
            </div>
        </div>

        <div class="help-tech-item help-tech-item--warning">
            <div class="help-tech-header">${t('integrationReqListTitle')}</div>
            <div class="help-tech-desc">
                <ul class="help-tech-list-ul">
                    <li>${t('integrationReqListName')}</li>
                    <li>${t('integrationReqListCompany')}</li>
                    <li>${t('integrationReqListINN')}</li>
                </ul>
            </div>
        </div>
    `;
    container.appendChild(requirementsSection);

    // ====3. МЕХАНИЗМ ОБНОВЛЕНИЯ===============================
    const lifecycleSection = document.createElement('section');
    lifecycleSection.className = 'help-section';

    lifecycleSection.innerHTML = `
        <h2>${t('integrationLifecycleTitle')}</h2>
        <p class="help-tech-intro">${t('integrationLifecycleIntro')}</p>
        <div class="help-logic">
            <div class="help-logic-block">
                <ol class="help-tech-list-ul">
                    <li>${t('integrationStep1')}</li>
                    <li>${t('integrationStep2')}</li>
                    <li>${t('integrationStep3')}</li>
                    <li>${t('integrationStep4')}</li>
                    <li>${t('integrationStep5')}</li>
                </ol>
            </div>
        </div>
    `;
    container.appendChild(lifecycleSection);

    // ====3.5. ЗАЩИТА ОТ ГОНКИ СОСТОЯНИЙ========================
    const raceSection = document.createElement('section');
    raceSection.className = 'help-section';

    raceSection.innerHTML = `
        <h2>${t('integrationRaceTitle')}</h2>
        <p class="help-tech-intro">${t('integrationRaceDesc')}</p>
        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-desc">${t('integrationRaceStep1')}</div>
            </div>
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-desc">${t('integrationRaceStep2')}</div>
            </div>
            <div class="help-tech-item help-tech-item--success">
                <div class="help-tech-desc">${t('integrationRaceStep3')}</div>
            </div>
        </div>
    `;
    container.appendChild(raceSection);

    // ====3.6. НАДЕЖНЫЕ МАРКЕРЫ СТРАНИЦ========================
    const markerSection = document.createElement('section');
    markerSection.className = 'help-section';

    markerSection.innerHTML = `
        <h2>${t('integrationMarkerTitle')}</h2>
        <p class="help-tech-intro">${t('integrationMarkerDesc')}</p>
        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-header">/todo</div>
                <div class="help-tech-desc">${t('integrationMarkerTodo')}</div>
            </div>
            <div class="help-tech-item help-tech-item--info">
                <div class="help-tech-header">/leads/list/</div>
                <div class="help-tech-desc">${t('integrationMarkerLeads')}</div>
            </div>
            <div class="help-tech-note" style="margin-top: 16px;">
                ${t('integrationMarkerNote')}
            </div>
        </div>
    `;
    container.appendChild(markerSection);

    // ====4. ТОЧКИ ОТКАЗА======================================
    const failuresSection = document.createElement('section');
    failuresSection.className = 'help-section';

    failuresSection.innerHTML = `
        <h2>⚠${t('integrationFailuresTitle')}</h2>
        <div class="help-tech-list">
            <div class="help-tech-item help-tech-item--danger">
                <div class="help-tech-header">${t('integrationFailSpinner')}</div>
                <div class="help-tech-desc">${t('integrationFailSpinnerDesc')}</div>
            </div>
            <div class="help-tech-item help-tech-item--danger">
                <div class="help-tech-header">${t('integrationFailSelectors')}</div>
                <div class="help-tech-desc">${t('integrationFailSelectorsDesc')}</div>
            </div>
            <div class="help-tech-item help-tech-item--danger">
                <div class="help-tech-header">${t('integrationFailContainer')}</div>
                <div class="help-tech-desc">${t('integrationFailContainerDesc')}</div>
            </div>
            <div class="help-tech-item help-tech-item--danger">
                <div class="help-tech-header">${t('integrationFailTitle')}</div>
                <div class="help-tech-desc">${t('integrationFailTitleDesc')}</div>
            </div>
        </div>
    `;
    container.appendChild(failuresSection);

    // ====5. ДИАГНОСТИКА=======================================
    const diagSection = document.createElement('section');
    diagSection.className = 'help-section';

    diagSection.innerHTML = `
        <h2>${t('integrationDiagTitle')}</h2>
        <div class="help-tech-item help-tech-item--purple">
            <div class="help-tech-desc">
                ${t('integrationDiagDesc')}
            </div>
        </div>
    `;
    container.appendChild(diagSection);
}