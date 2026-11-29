// AI settings: Gemini key (device only), model names, data saver and the privacy notice.
import { useState } from 'preact/hooks';
import { panel } from '../../apps/editor/state';
import { Icon } from '../../apps/editor/ui/icons';
import { ai, updateAi, hasKey, DEFAULT_MODEL, DEFAULT_TTS } from './settings';
import { testConnection, GeminiError } from './gemini';

export function AiSettingsPanel() {
  const s = ai.value;
  const [keyDraft, setKeyDraft] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  async function test() {
    setTesting(true);
    setStatus(null);
    try {
      await testConnection();
      setStatus({ ok: true, text: `החיבור עובד עם המודל ${ai.value.model}.` });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof GeminiError ? `${e.message}${e.detail ? `\nתשובת Google: ${e.detail}` : ''}` : 'החיבור נכשל.' });
    }
    setTesting(false);
  }

  return (
    <div class="sheet" role="dialog" aria-label="הגדרות AI">
      <header class="sheet-head">
        <h2>הגדרות AI</h2>
        <span class="grow" />
        <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>
      </header>
      <div class="sheet-body">
        <p class="note">ה-AI משתמש ב-Gemini של Google בחינם, עם מפתח אישי שלך. המפתח נשמר רק בטלפון הזה.</p>

        {hasKey() ? (
          <div class="key-row">
            <span>מפתח שמור: ‎…{s.apiKey.trim().slice(-4)}</span>
            <button class="toggle danger" onClick={() => { if (confirm('למחוק את המפתח מהטלפון?')) updateAi({ apiKey: '' }); }}>מחיקה</button>
          </div>
        ) : (
          <label class="field">
            <span class="field-label">מפתח Gemini</span>
            <input class="text-field" type="password" autocomplete="off" autocapitalize="off" spellcheck={false} dir="ltr"
              placeholder="הדבק כאן את המפתח" value={keyDraft} onInput={(e) => setKeyDraft((e.target as HTMLInputElement).value)} />
            <button class="btn-primary" disabled={keyDraft.trim().length < 20}
              onClick={() => { updateAi({ apiKey: keyDraft.trim() }); setKeyDraft(''); void test(); }}>שמירה ובדיקה</button>
          </label>
        )}

        {hasKey() && <button class="toggle" disabled={testing} onClick={() => void test()}>{testing ? 'בודק…' : 'בדיקת חיבור'}</button>}
        {status && <p class={`note ${status.ok ? 'ok' : 'error'}`} role="status">{status.text}</p>}

        <button class={`toggle ${s.wifiOnly ? 'on' : ''}`} aria-pressed={s.wifiOnly} onClick={() => updateAi({ wifiOnly: !s.wifiOnly })}>
          {s.wifiOnly ? 'חיסכון בנתונים: פעיל (אשאל לפני כל שליחה אם אתה ב-Wi-Fi)' : 'חיסכון בנתונים: כבוי'}
        </button>

        <details class="advanced">
          <summary>מתקדם: שמות המודלים</summary>
          <label class="field">
            <span class="field-label">מודל להבנת שמע ווידאו</span>
            <input class="text-field" dir="ltr" value={s.model} onChange={(e) => updateAi({ model: (e.target as HTMLInputElement).value.trim() || DEFAULT_MODEL })} />
          </label>
          <label class="field">
            <span class="field-label">מודל לקול AI</span>
            <input class="text-field" dir="ltr" value={s.ttsModel} onChange={(e) => updateAi({ ttsModel: (e.target as HTMLInputElement).value.trim() || DEFAULT_TTS })} />
          </label>
          <p class="note">Google מחליפה מודלים מדי פעם. אם מופיעה שגיאה "המודל לא נמצא", אפשר לכתוב כאן שם אחר מהרשימה החינמית שלה.</p>
        </details>

        <p class="note">בשכבה החינמית Google משתמשת בתוכן שנשלח אליה כדי לשפר את המוצרים שלה. לפני כל שליחה תראה מה נשלח ותוכל לבטל.</p>
      </div>
    </div>
  );
}
