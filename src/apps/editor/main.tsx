import '../../styles/tokens.css';
import './editor.css';
import { render } from 'preact';
import { App } from './App';
import { loadSaved, saveNow, project } from '../../project/store';
import { restore } from '../../engine/library';
import { loadCustomFonts } from '../../features/text/fonts';
import { player } from './preview/player';
import { say } from './state';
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
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }
}

// iOS may kill the app in the background: save whenever it leaves the screen.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { player.pause(); void saveNow(); } });
window.addEventListener('pagehide', () => void saveNow());

// Offline support in the published app. A new version waits until the user reopens the app.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) say('יש גרסה חדשה של האפליקציה. היא תיטען בפתיחה הבאה.', 5000);
      });
    });
  }).catch((e) => console.warn('service worker', e));
}

// Development only (never in the published app): lets automated tests add clips without the file picker.
if (import.meta.env.DEV) {
  void Promise.all([import('./actions'), import('../../project/store'), import('../../features/ai/gemini'), import('./state')]).then(([a, s, g, st]) =>
    Object.assign(window, { __addClips: a.addClips, __dev: { actions: a, store: s, gemini: g, state: st } }));
}

void boot();
