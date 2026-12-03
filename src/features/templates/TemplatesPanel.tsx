// Templates: pick a look for the whole video. Applied in one step, and one undo takes it back.
import { useState } from 'preact/hooks';
import { project, change } from '../../project/store';
import { say } from '../../apps/editor/state';
import { Sheet } from '../../apps/editor/ui/Sheet';
import { ensureFont } from '../text/fonts';
import { TEMPLATES, applyTemplate } from './templates';

export function TemplatesPanel() {
  const [title, setTitle] = useState('');
  const [used, setUsed] = useState<string | null>(null);
  const hasClips = project.value.clips.length > 0;

  async function use(id: string) {
    const t = TEMPLATES.find((x) => x.id === id)!;
    await ensureFont(t.title.font, true, title);
    await ensureFont(t.captions.font, true);
    let short = 0;
    change((p) => { short = applyTemplate(p, t, title); });
    setUsed(id);
    say(`הוחלה התבנית "${t.name}"${short ? `, ו-${short} קליפים קוצרו לקצב` : ''}. ביטול (↶) מחזיר הכל.`, 5000);
  }

  return (
    <Sheet title="תבניות" help="תבנית נותנת לכל הסרטון סגנון בלחיצה אחת: צבע, קצב חיתוך, מעברים, תנועת מצלמה, כותרת פתיחה וסגנון כתוביות. הסרטונים שלך נשארים שלך, והכל ניתן לשינוי אחר כך. ביטול (↶) מחזיר את המצב הקודם.">
      {!hasClips && <p class="note">הוסף קודם קליפים, ואז בחר תבנית.</p>}
      <label class="field">
        <span class="field-label">כותרת פתיחה (לא חובה)</span>
        <input class="text-field" value={title} maxLength={60} placeholder="למשל: סוף שבוע באילת" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
      </label>
      <div class="tpl-grid">
        {TEMPLATES.map((t) => (
          <button key={t.id} class={`tpl ${used === t.id ? 'on' : ''}`} disabled={!hasClips} onClick={() => void use(t.id)}>
            <span class="tpl-art" style={{ background: `linear-gradient(135deg, ${t.swatch[0]}, ${t.swatch[1]})` }}>
              <span style={{ fontFamily: `"${t.title.font}"`, color: t.title.color, background: t.title.background ?? 'transparent', WebkitTextStroke: t.title.stroke ? `1px ${t.title.stroke}` : undefined }}>
                {title.trim() || t.name}
              </span>
            </span>
            <b>{t.name}</b>
            <small>{t.about}</small>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
