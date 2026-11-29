// App menu: new project, storage use, diagnostics.
import { useEffect, useState } from 'preact/hooks';
import { resetProject } from '../../../project/store';
import { panel, select } from '../state';
import { Icon } from '../ui/icons';

export function MenuPanel() {
  const [usage, setUsage] = useState('');
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => {
      if (e?.quota) setUsage(`תפוס ${((e.usage ?? 0) / 1e9).toFixed(1)}GB מתוך ${(e.quota / 1e9).toFixed(0)}GB`);
    });
  }, []);
  return (
    <div class="sheet" role="dialog" aria-label="תפריט">
      <header class="sheet-head">
        <h2>תפריט</h2>
        <span class="grow" />
        <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>
      </header>
      <div class="sheet-body menu">
        <button class="menu-item" onClick={() => {
          if (confirm('להתחיל פרויקט חדש? הפרויקט הנוכחי יימחק.')) { resetProject(); select(null); }
        }}>פרויקט חדש</button>
        <button class="menu-item" onClick={() => (panel.value = 'ai-settings')}>הגדרות AI (Gemini)</button>
        <a class="menu-item" href="./diagnostics.html">אבחון: בדיקת הטלפון ושליחת דוח</a>
        <button class="menu-item" onClick={() => (panel.value = 'storage')}>אחסון, גיבוי ודוח שגיאות</button>
        {usage && <p class="note">אחסון: {usage}</p>}
      </div>
    </div>
  );
}
