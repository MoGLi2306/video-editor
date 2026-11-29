// "Before sending to Gemini" dialog: shows what is sent and how big it is, and asks for approval.
// The first time it also explains that free-tier data may be used by Google.
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { ai, updateAi, hasKey } from './settings';
import { panel } from '../../apps/editor/state';

interface Request { title: string; items: string[]; bytes: number; session?: string; resolve: (ok: boolean) => void }
const pending = signal<Request | null>(null);
/** Small text-only flows (like the chat) the user allowed for the rest of this app session. */
const allowed = new Set<string>();

const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1e3))}KB`);

/** Resolves true only if the user approves. Opens AI settings when there is no key yet. */
export function askSend(title: string, items: string[], bytes: number, session?: string): Promise<boolean> {
  if (!hasKey()) {
    panel.value = 'ai-settings';
    return Promise.resolve(false);
  }
  if (session && allowed.has(session)) return Promise.resolve(true);
  return new Promise((resolve) => { pending.value = { title, items, bytes, session, resolve }; });
}

export function ConsentDialog() {
  const r = pending.value;
  const [wifi, setWifi] = useState(false);
  const [remember, setRemember] = useState(false);
  if (!r) return null;
  const first = !ai.value.privacyAccepted;
  const needWifi = ai.value.wifiOnly;
  const done = (ok: boolean) => {
    if (ok && first) updateAi({ privacyAccepted: true });
    if (ok && remember && r.session) allowed.add(r.session);
    pending.value = null;
    setWifi(false);
    setRemember(false);
    r.resolve(ok);
  };
  return (
    <div class="modal-back" role="presentation">
      <div class="modal" role="dialog" aria-modal="true" aria-label={r.title}>
        <h2>{r.title}</h2>
        <p>זה יישלח ל-Gemini של Google:</p>
        <ul class="send-list">{r.items.map((it) => <li key={it}>{it}</li>)}</ul>
        <p class="note">גודל כולל: {fmt(r.bytes)}. קובצי המקור עצמם לא נשלחים.</p>
        {first && <p class="note warn">חשוב לדעת: בשכבה החינמית Google משתמשת בתוכן שנשלח כדי לשפר את המוצרים שלה. אל תשלח משהו פרטי שאתה לא רוצה ש-Google תראה.</p>}
        {needWifi && (
          <label class="check">
            <input type="checkbox" checked={wifi} onChange={(e) => setWifi((e.target as HTMLInputElement).checked)} />
            אני מחובר ל-Wi-Fi, או שאני מסכים להשתמש בחבילת הגלישה
          </label>
        )}
        {r.session && (
          <label class="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember((e.target as HTMLInputElement).checked)} />
            לא לשאול שוב על הודעות כאלה עד שהאפליקציה נסגרת
          </label>
        )}
        <div class="modal-actions">
          <button class="btn-primary" disabled={needWifi && !wifi} onClick={() => done(true)}>שליחה</button>
          <button class="toggle" onClick={() => done(false)}>ביטול</button>
        </div>
      </div>
    </div>
  );
}
