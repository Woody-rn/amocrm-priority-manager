import type { ChangelogData, ChangelogVersion } from '../../shared/types';

const VISIBLE_RELEASES = 5;

function createVersionElement(v: ChangelogVersion): HTMLElement {
    const item = document.createElement('div');
    item.className = 'help-version-item';

    item.innerHTML = `
        <div class="help-version-header">
            <span class="help-version-number">v${v.version}</span>
        </div>
        <ul class="help-version-changes">
            ${v.changes.map((c) => `<li>${c}</li>`).join('')}
        </ul>
    `;

    return item;
}

export function renderHistory(container: HTMLElement, changelog: ChangelogData): void {
    container.innerHTML = '';

    const section = document.createElement('section');
    section.className = 'help-section';

    const title = document.createElement('h2');
    title.textContent = 'История версий';
    section.appendChild(title);

    const recentVersions = changelog.versions.slice(0, VISIBLE_RELEASES);
    const olderVersions = changelog.versions.slice(VISIBLE_RELEASES);

    recentVersions.forEach((v) => {
        section.appendChild(createVersionElement(v));
    });

    if (olderVersions.length > 0) {
        const olderWrapper = document.createElement('div');
        olderWrapper.style.display = 'none';

        olderVersions.forEach((v) => {
            olderWrapper.appendChild(createVersionElement(v));
        });

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'btn btn-small';
        toggleBtn.style.cssText = 'margin-top: 8px; width: 100%; justify-content: center;';
        toggleBtn.textContent = `Показать ранние версии (ещё ${olderVersions.length}) ▾`;

        toggleBtn.addEventListener('click', () => {
            const isExpanded = olderWrapper.style.display !== 'none';
            olderWrapper.style.display = isExpanded ? 'none' : 'block';
            toggleBtn.textContent = isExpanded
                ? `Показать ранние версии (ещё ${olderVersions.length}) ▾`
                : 'Свернуть ранние версии ▴';
        });

        section.appendChild(olderWrapper);
        section.appendChild(toggleBtn);
    }

    container.appendChild(section);
}
