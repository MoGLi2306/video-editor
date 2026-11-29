// AI settings, stored on this device only (localStorage). The key never goes into code, Git or logs.
import { signal, effect } from '@preact/signals';

export interface AiSettings {
  apiKey: string;
  /** Model for text, audio and video understanding. Free-tier models change; this is editable. */
  model: string;
  ttsModel: string;
  /** Data saver: ask "are you on Wi-Fi?" before every upload (iOS doesn't tell web apps the network type). */
  wifiOnly: boolean;
  /** The user saw that free-tier data may be used by Google to improve its products. */
  privacyAccepted: boolean;
}

const KEY = 'ai-settings';
// Checked 2026-11-29 with a real free key: gemini-3.5-flash-lite answers in <1s; gemini-3.8-flash did not answer in 2 minutes;
// gemini-2.5-flash-lite is "no longer available to new users".
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_TTS = 'gemini-3.8-flash-tts';

function load(): AiSettings {
  const base: AiSettings = { apiKey: '', model: DEFAULT_MODEL, ttsModel: DEFAULT_TTS, wifiOnly: true, privacyAccepted: false };
  try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return base; }
}

export const ai = signal<AiSettings>(load());
effect(() => { try { localStorage.setItem(KEY, JSON.stringify(ai.value)); } catch { /* private mode */ } });

export function updateAi(patch: Partial<AiSettings>) { ai.value = { ...ai.value, ...patch }; }
export const hasKey = () => ai.value.apiKey.trim().length > 20;

/** Removes anything that looks like an API key from text before it is shown or logged. */
export function redact(s: string): string {
  const k = ai.value.apiKey.trim();
  let out = k ? s.split(k).join('[key]') : s;
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[key]');
  return out;
}
