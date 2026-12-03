// Project state with undo/redo and debounced autosave to IndexedDB.
import { signal, computed, effect } from '@preact/signals';
import { get, set, del } from 'idb-keyval';
import { emptyProject, layout, validate, setOutputFormat, type Project } from './types';

const KEY = 'project:current';
const MAX_HISTORY = 100;

export const project = signal<Project>(emptyProject());
// the output size (and so the preview shape and the export) always follows the open project's format
effect(() => setOutputFormat(project.value.format));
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

/** Throws away a live edit that was not committed (e.g. a drag the phone cancelled). */
export function rollback() {
  if (!liveBase) return;
  project.value = liveBase;
  liveBase = null;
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

// ---------- saving: several projects (drafts), one open at a time ----------
export interface ProjectSummary { id: string; name: string; updatedAt: number; duration: number; clips: number }
const INDEX = 'projects:index';
const CURRENT = 'current-project';
const keyOf = (id: string) => `project:${id}`;
export const projects = signal<ProjectSummary[]>([]);

const summary = (p: Project): ProjectSummary =>
  ({ id: p.id, name: p.name, updatedAt: p.updatedAt, duration: layout(p).duration, clips: p.clips.length });

async function writeProject(p: Project) {
  await set(keyOf(p.id), p);
  const list = projects.value.filter((x) => x.id !== p.id);
  if (p.clips.length || p.texts.length || p.audio.length || list.length === 0) list.unshift(summary(p));
  list.sort((a, b) => b.updatedAt - a.updatedAt);
  projects.value = list;
  await set(INDEX, list);
  try { localStorage.setItem(CURRENT, p.id); } catch { /* ignore */ }
}

let saveTimer: number | undefined;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void writeProject(project.value).catch((e) => console.error('save failed', e)), 400);
}

/** Save immediately (e.g. when the app goes to the background). */
export function saveNow() {
  clearTimeout(saveTimer);
  return writeProject(project.value);
}

function open(p: Project) {
  past.length = 0; future.length = 0; liveBase = null;
  project.value = p;
  syncFlags();
}

/** Loads the project list and the last open project. Moves an old single project over once. */
export async function loadSaved(): Promise<boolean> {
  try {
    projects.value = (await get<ProjectSummary[]>(INDEX)) ?? [];
    const old = await get<Project>(KEY);
    if (old && old.version === 1) {
      await writeProject(old);
      await del(KEY);
    }
    const id = localStorage.getItem(CURRENT) ?? projects.value[0]?.id;
    const p = id ? await get<Project>(keyOf(id)) : undefined;
    if (p && p.version === 1) { open(p); return true; }
  } catch (e) { console.error('load failed', e); }
  return false;
}

/** Starts a new, empty project. The previous one stays in the list. */
export async function newProject(name?: string) {
  await saveNow();
  const p = emptyProject();
  const n = projects.value.length + 1;
  p.name = name ?? `פרויקט ${n}`;
  open(p);
  await writeProject(p);
}

export async function openProject(id: string): Promise<boolean> {
  if (id === project.value.id) return true;
  await saveNow();
  const p = await get<Project>(keyOf(id));
  if (!p) return false;
  open(p);
  try { localStorage.setItem(CURRENT, id); } catch { /* ignore */ }
  return true;
}

export async function renameProject(id: string, name: string) {
  if (id === project.value.id) { project.value = { ...project.value, name }; await saveNow(); return; }
  const p = await get<Project>(keyOf(id));
  if (p) { p.name = name; await writeProject(p); }
}

export async function duplicateProject(id: string) {
  await saveNow();
  const p = await get<Project>(keyOf(id));
  if (!p) return;
  const copy: Project = { ...structuredClone(p), id: emptyProject().id, name: `${p.name} (עותק)`, updatedAt: Date.now() };
  await writeProject(copy);
  if (project.value.id === id) await writeProject(project.value); // keep the open one first in the list
}

/** Deletes a project. Returns media ids that no other project uses (safe to delete from storage). */
export async function deleteProject(id: string): Promise<string[]> {
  const gone = await get<Project>(keyOf(id));
  await del(keyOf(id));
  projects.value = projects.value.filter((x) => x.id !== id);
  await set(INDEX, projects.value);
  const usedElsewhere = new Set<string>();
  for (const s of projects.value) {
    const p = s.id === project.value.id ? project.value : await get<Project>(keyOf(s.id));
    if (p) for (const m of Object.keys(p.media)) usedElsewhere.add(m);
  }
  if (id === project.value.id) {
    const next = projects.value[0] ? await get<Project>(keyOf(projects.value[0].id)) : undefined;
    if (next) open(next); else await newProject();
  }
  return Object.keys(gone?.media ?? {}).filter((m) => !usedElsewhere.has(m) && !project.value.media[m]);
}

/** Kept for older callers: same as starting a new project. */
export function resetProject() { void newProject(); }
