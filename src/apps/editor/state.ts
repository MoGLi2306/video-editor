// UI-only state of the editor screen (not saved in the project).
import { signal } from '@preact/signals';

export type Selection = { kind: 'clip' | 'text' | 'audio' | 'overlay'; id: string } | null;
export type Panel =
  | null | 'speed' | 'volume' | 'frame' | 'filter' | 'transition'
  | 'text-edit' | 'text-style' | 'text-anim' | 'audio-volume' | 'record' | 'export' | 'menu' | 'ai-settings' | 'captions' | 'voice' | 'auto-edit' | 'chat' | 'storage' | 'motion' | 'effect' | 'overlay' | 'projects' | 'adjust' | 'beats' | 'sfx' | 'format' | 'templates';

export const selection = signal<Selection>(null);
export const panel = signal<Panel>(null);
/** Clips the format sheet asks about (just imported). null = every clip. */
export const fitQueue = signal<string[] | null>(null);
/** Cut index for the transition panel (transition before clip i). */
export const transitionTarget = signal<number>(-1);
/** Timeline zoom: pixels per second. */
export const pxPerSec = signal(60);
export const toast = signal<string | null>(null);
export const busy = signal<string | null>(null);

let toastTimer: number | undefined;
export function say(msg: string, ms = 2600) {
  toast.value = msg;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = null), ms);
}

export function select(s: Selection) {
  selection.value = s;
  panel.value = null;
}
