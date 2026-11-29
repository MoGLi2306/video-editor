// Project state with undo/redo and debounced autosave to IndexedDB.
import { signal, computed } from '@preact/signals';
import { get, set } from 'idb-keyval';
import { emptyProject, layout, validate, type Project } from './types';

const KEY = 'project:current';
const MAX_HISTORY = 100;

export const project = signal<Project>(emptyProject());
const past: Project[] = [];
const future: Project[] = [];
export const canUndo = signal(false);
export const canRedo = signal(false);
export const timeline = computed(() => layout(project.value));

function syncFlags() {
  canUndo.value = past.length > 0;
  canRedo.value = future.length > 0;
}

/** Applies a change as one undoable step. The recipe gets a deep copy it may mutate. */
export function change(recipe: (draft: Project) => void): boolean {
  commit();
  const draft: Project = structuredClone(project.value);
  recipe(draft);
  const errs = validate(draft);
  if (errs.length) {
    console.warn('change rejected', errs);
    return false;
  }
  draft.updatedAt = Date.now();
  past.push(project.value);
  if (past.length > MAX_HISTORY) past.shift();
  future.length = 0;
  project.value = draft;
  syncFlags();
  scheduleSave();
  return true;
}

// Live changes (e.g. while a slider moves): shown at once, recorded as one undo step on commit().
let liveBase: Project | null = null;

export function live(recipe: (draft: Project) => void) {
  const draft: Project = structuredClone(project.value);
  recipe(draft);
  if (validate(draft).length) return;
  if (!liveBase) liveBase = project.value;
  project.value = draft;
}

export function commit() {
  if (!liveBase) return;
  past.push(liveBase);
  if (past.length > MAX_HISTORY) past.shift();
  future.length = 0;
  liveBase = null;
  project.value = { ...project.value, updatedAt: Date.now() };
  syncFlags();
  scheduleSave();
}

export function undo() {
  const prev = past.pop();
  if (!prev) return;
  future.push(project.value);
  project.value = prev;
  syncFlags();
  scheduleSave();
}

export function redo() {
  const next = future.pop();
  if (!next) return;
  past.push(project.value);
  project.value = next;
  syncFlags();
  scheduleSave();
}

let saveTimer: number | undefined;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void set(KEY, project.value).catch((e) => console.error('save failed', e)), 400);
}

/** Save immediately (e.g. when the app goes to the background). */
export function saveNow() {
  clearTimeout(saveTimer);
  return set(KEY, project.value);
}

export async function loadSaved(): Promise<boolean> {
  try {
    const p = await get<Project>(KEY);
    if (p && p.version === 1) { project.value = p; return true; }
  } catch (e) { console.error('load failed', e); }
  return false;
}

export function resetProject() {
  past.length = 0; future.length = 0;
  project.value = emptyProject();
  syncFlags();
  scheduleSave();
}
