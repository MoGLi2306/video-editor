// Storage and backup: how much space is used, clean-up, persistent storage, project backup/restore, error report.
import { useEffect, useState } from 'preact/hooks';
import { del, keys } from 'idb-keyval';
import { project, change, saveNow } from '../../project/store';
import { validate, type MediaRef, type Project } from '../../project/types';
import { listStored, clearTemp, removeStored, relink, restore, getFile } from '../../engine/library';
import { panel, say } from '../../apps/editor/state';
import { Icon } from '../../apps/editor/ui/icons';
import { report, clear as clearLog, read as readLog } from '../../lib/log';

const GB = (n: number) => `${(n / 1e9).toFixed(2)}GB`;
const MB = (n: number) => `${Math.round(n / 1e6)}MB`;

function pick(accept: string): Promise<File | null> {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept;
    i.onchange = () => res(i.files?.[0] ?? null);
    i.click();
  });
}

export function StoragePanel() {
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [stored, setStored] = useState<{ id: string; size: number }[]>([]);
  const [missing, setMissing] = useState<MediaRef[]>([]);
  const p = project.value;

  async function refresh() {
    try { const e = await navigator.storage.estimate(); setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 }); } catch { /* unknown */ }
    try { setPersisted(await navigator.storage.persisted()); } catch { setPersisted(null); }
    setStored(await listStored());
    setMissing(Object.values(project.value.media).filter((m) => !getFile(m.id)));
  }
  useEffect(() => { void refresh(); }, [p]);

  const used = new Set([...p.clips.map((c) => c.mediaId), ...p.audio.map((a) => a.mediaId)]);
  const unused = stored.filter((s) => !used.has(s.id));
  const unusedBytes = unused.reduce((n, s) => n + s.size, 0);
  const low = est && est.quota > 0 && est.quota - est.usage < 2e9;

  async function cleanUnused() {
    if (!confirm(`למחוק ${unused.length} קבצים שלא בשימוש (${MB(unusedBytes)})? קובצי המקור בגלריה לא נמחקים.`)) return;
    for (const s of unused) await removeStored(s.id);
    say('נוקה'); void refresh();
  }

  async function cleanTemp() {
    const freed = await clearTemp();
    let n = 0;
    if (confirm('למחוק גם את ניתוחי ה-AI השמורים? (בפעם הבאה הקליפים יישלחו לניתוח מחדש)')) {
      for (const k of await keys()) if (String(k).startsWith('analysis:')) { await del(k); n++; }
    }
    say(`פונו ${MB(freed)}${n ? `, ונמחקו ${n} ניתוחים` : ''}`); void refresh();
  }

  async function removeModel() {
    if (!confirm('למחוק את מודל הכתוביות שעל הטלפון (כ-250MB)? אפשר להוריד אותו שוב אחר כך.')) return;
    await caches.delete('transformers-cache');
    localStorage.removeItem('whisper-ready');
    say('המודל נמחק'); void refresh();
  }

  async function backup() {
    await saveNow();
    const data = JSON.stringify({ app: 'video-editor', version: 1, savedAt: new Date().toISOString(), project: project.value });
    const file = new File([data], `${(p.name || 'project').replace(/[\\/:*?"<>|]/g, '')}-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* closed */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  }

  async function restoreBackup() {
    const f = await pick('.json,application/json');
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const np: Project = data?.project;
      if (data?.app !== 'video-editor' || !np || validate(np).length) throw new Error('bad');
      if (!confirm('לטעון את הגיבוי? הפרויקט הנוכחי יוחלף (אפשר לבטל עם ↶).')) return;
      change((d) => { d.name = np.name; d.media = np.media; d.clips = np.clips; d.texts = np.texts; d.audio = np.audio; });
      const miss = await restore(np.media);
      say(miss.length ? `הגיבוי נטען. ${miss.length} קבצים חסרים: בחר אותם שוב למטה.` : 'הגיבוי נטען');
      void refresh();
    } catch { say('הקובץ הזה לא גיבוי תקין של האפליקציה.', 4000); }
  }

  async function relinkOne(m: MediaRef) {
    const f = await pick(m.kind === 'video' ? 'video/*,.mp4,.mov' : 'audio/*');
    if (!f) return;
    if (await relink(m, f)) { say(`${m.name} חובר`); void refresh(); }
    else say('זה לא נראה אותו קובץ (האורך שונה). בחר את הקובץ המקורי.', 4000);
  }

  async function copyReport() {
    const text = report({
      clips: p.clips.length, media: Object.keys(p.media).length, missing: missing.length,
      storage: est ? `${GB(est.usage)} / ${GB(est.quota)}` : 'unknown', persisted: String(persisted),
      whisper: localStorage.getItem('whisper-ready') === '1',
    });
    try { await navigator.clipboard.writeText(text); say('הדוח הועתק. הדבק אותו בצ\'אט איתי.'); }
    catch { prompt('העתק את הדוח:', text); }
  }

  return (
    <div class="sheet tall" role="dialog" aria-label="אחסון וגיבוי">
      <header class="sheet-head">
        <h2>אחסון וגיבוי</h2>
        <span class="grow" />
        <button class="icon-btn" aria-label="סגור" onClick={() => (panel.value = null)}><Icon name="close" size={20} /></button>
      </header>
      <div class="sheet-body">
        {est && <>
          <div class="bar"><span style={{ width: `${Math.min(100, (est.usage / Math.max(1, est.quota)) * 100)}%` }} /></div>
          <p class={`note ${low ? 'error' : ''}`}>תפוס {GB(est.usage)} מתוך {GB(est.quota)} שמותרים לאפליקציה.{low ? ' המקום עומד להיגמר: נקה קבצים לפני ייבוא נוסף.' : ''}</p>
        </>}
        <p class="note">
          {persisted ? 'האחסון קבוע: iOS לא ימחק את הקבצים לבד.' : 'האחסון עוד לא קבוע, ו-iOS עלול למחוק קבצים כשהמכשיר מלא.'}
          {!persisted && <button class="link" onClick={() => void navigator.storage.persist?.().then(setPersisted)}> לבקש אחסון קבוע</button>}
        </p>

        <p class="field-label">ניקוי</p>
        <button class="toggle" disabled={!unused.length} onClick={() => void cleanUnused()}>קבצים שלא בשימוש בפרויקט ({unused.length}, {MB(unusedBytes)})</button>
        <button class="toggle" onClick={() => void cleanTemp()}>קבצים זמניים (ייצוא ובדיקות)</button>
        {localStorage.getItem('whisper-ready') === '1' && <button class="toggle" onClick={() => void removeModel()}>מודל הכתוביות שעל הטלפון (כ-250MB)</button>}

        <p class="field-label">גיבוי</p>
        <button class="toggle" onClick={() => void backup()}>שמירת גיבוי של הפרויקט (קובץ קטן, בלי הסרטונים)</button>
        <button class="toggle" onClick={() => void restoreBackup()}>טעינת פרויקט מגיבוי</button>
        {missing.length > 0 && <>
          <p class="note error">חסרים קבצים. בחר כל אחד מהגלריה או מהקבצים:</p>
          <ul class="pick-list">{missing.map((m) => (
            <li key={m.id}><button class="toggle" onClick={() => void relinkOne(m)}>{m.name} ({Math.round(m.duration)} שנ׳)</button></li>
          ))}</ul>
        </>}

        <p class="field-label">דוח לשליחה</p>
        <button class="toggle" onClick={() => void copyReport()}>העתק דוח שגיאות ({readLog().length})</button>
        {readLog().length > 0 && <button class="link" onClick={() => { clearLog(); void refresh(); }}>לנקות את הדוח</button>}
      </div>
    </div>
  );
}
