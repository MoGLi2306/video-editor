// Small DOM and formatting helpers shared by the feasibility steps. No app state here.
import type { Status } from './report';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export const icon = (s: Status) =>
  `<svg class="is-${s === 'running' ? 'na' : s}" aria-hidden="true"><use href="#i-${s === 'running' ? 'na' : s}"/></svg>`;

export function line(el: HTMLElement, s: Status, text: string): void {
  const p = document.createElement('p');
  p.className = 'verdict-line';
  p.innerHTML = icon(s);
  const span = document.createElement('span');
  span.textContent = text;
  p.appendChild(span);
  el.appendChild(p);
}

export const fmtSize = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(1, Math.round(n / 1e6))}MB`);
export const fmtDur = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export function resLabel(w: number, h: number): string {
  const short = Math.min(w, h);
  if (short >= 2160) return '4K';
  if (short >= 1500) return '2.7K';
  if (short >= 1080) return '1080p';
  if (short >= 720) return '720p';
  return `${w}x${h}`;
}


const RING = 326.7;
export function meter(p: number, sub: string): void {
  const pct = Math.max(0, Math.min(1, p));
  $('ring-fill').style.strokeDashoffset = String(RING * (1 - pct));
  $('meter-pct').textContent = `${Math.round(pct * 100)}%`;
  $('meter-sub').textContent = sub;
}

