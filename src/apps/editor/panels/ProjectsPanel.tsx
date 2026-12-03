// "My projects": every draft of the trip, newest first. Open, rename, duplicate, delete, or start a new one.
import { project, projects, newProject, openProject, renameProject, duplicateProject, deleteProject } from '../../../project/store';
import { restore, removeStored } from '../../../engine/library';
import { panel, select, say } from '../state';
import { player } from '../preview/player';
import { Icon } from '../ui/icons';
import { fmtTime } from '../ui/format';

const when = (t: number) => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

async function afterOpen() {
  select(null);
  const missing = await restore(project.value.media);
  if (missing.length) say(`${missing.length} קבצים חסרים בפרויקט הזה. אפשר לחבר אותם מחדש בתפריט ← אחסון.`, 5000);
  player.seek(0);
  panel.value = null;
}

export function ProjectsPanel() {
  const list = projects.value;
  const current = project.value.id;
  return (
    <div class="sheet tall" role="dialog" aria-label="הפרויקטים שלי">
      <header class="sheet-head">
        <h2>הפרויקטים שלי</h2>
        <span class="grow" />
        <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>
      </header>
      <div class="sheet-body">
        <button class="btn-primary" onClick={() => void newProject().then(afterOpen)}><Icon name="add" /> פרויקט חדש</button>
        {!list.length && <p class="note">עוד אין פרויקטים שמורים.</p>}
        <ul class="project-list">
          {list.map((p) => (
            <li key={p.id} class={p.id === current ? 'current' : ''}>
              <button class="project-open" onClick={() => void openProject(p.id).then((ok) => ok ? afterOpen() : say('לא הצלחתי לפתוח את הפרויקט'))}>
                <span class="project-name">{p.name}</span>
                <span class="project-meta">{p.clips} קליפים · {fmtTime(p.duration)} · {when(p.updatedAt)}{p.id === current ? ' · פתוח עכשיו' : ''}</span>
              </button>
              <span class="project-actions">
                <button aria-label="שינוי שם" onClick={() => { const n = prompt('שם הפרויקט:', p.name); if (n?.trim()) void renameProject(p.id, n.trim()); }}><Icon name="edit" size={18} /></button>
                <button aria-label="שכפול" onClick={() => void duplicateProject(p.id).then(() => say('הפרויקט שוכפל'))}><Icon name="duplicate" size={18} /></button>
                <button aria-label="מחיקה" onClick={() => {
                  if (!confirm(`למחוק את "${p.name}"? אי אפשר לשחזר. קובצי המקור בגלריה לא נמחקים.`)) return;
                  void deleteProject(p.id).then(async (orphans) => {
                    for (const m of orphans) await removeStored(m);
                    if (p.id === current) await afterOpen();
                    say('הפרויקט נמחק');
                  });
                }}><Icon name="trash" size={18} /></button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
