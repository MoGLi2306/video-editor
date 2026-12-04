import '../../styles/tokens.css';
import './styles/layout.css';
import './styles/timeline.css';
import './styles/sheets.css';
import './styles/panels.css';
import { render } from 'preact';
import { App } from './App';
import { loadSaved, saveNow, project } from '../../project/store';
import { restore } from '../../engine/library';
import { loadCustomFonts } from '../../features/text/fonts';
import { player } from './preview/player';
import { say, panel } from './state';
import { interruptedJob } from '../../lib/jobs';
import { installErrorLog } from '../../lib/log';

installErrorLog();

async function boot() {
  render(<App />, document.getElementById('app')!);
  await loadCustomFonts();
  if (await loadSaved()) {
    const missing = await restore(project.value.media);
    if (missing.length) say(`${missing.length} קבצים לא נמצאו באחסון. הוסף אותם שוב.`, 5000);
    player.seek(0);
  }
  // iOS may have closed the app in the middle of a long job: say so and offer to continue
  const job = interruptedJob();
  if (job === 'export') { say('הייצוא נקטע כשהאפליקציה נסגרה. הפרויקט שמור. לחץ "התחל ייצוא" כדי לייצא שוב, והשאר את המסך דולק.', 8000); panel.value = 'export'; }
  if (job === 'auto-edit') { say('העריכה האוטומטית נקטעה. מה שכבר נותח נשמר, ובהפעלה הבאה היא תמשיך מאותה נקודה.', 8000); panel.value = 'auto-edit'; }
  // ask the browser to keep our files (may wait for a prompt, so never block on it)
  void navigator.storage?.persist?.().catch(() => {});
}

// iOS may kill the app in the background: save whenever it leaves the screen.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { player.pause(); void saveNow(); } });
window.addEventListener('pagehide', () => void saveNow());

// Offline support in the published app. A new version waits until the user reopens the app.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadOldVersion = !!navigator.serviceWorker.controller; // first install is not an "update"
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && hadOldVersion) say('יש גרסה חדשה של האפליקציה. היא תיטען בפתיחה הבאה.', 5000);
      });
    });
  }).catch((e) => console.warn('service worker', e));
}

// Development only (never in the published app): lets automated tests add clips without the file picker.
if (import.meta.env.DEV) {
  void Promise.all([import('./actions'), import('../../project/store'), import('../../features/ai/gemini'), import('./state'), import('../../engine/render'), import('../../engine/library')])
    .then(([a, s, g, st, r, lib]) =>
      Object.assign(window, { __addClips: a.addClips, __dev: { actions: a, store: s, gemini: g, state: st, render: r, library: lib } }));
}

void boot();
