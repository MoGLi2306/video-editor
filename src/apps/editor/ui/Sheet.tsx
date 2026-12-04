// Bottom sheet for a tool, with a short "what does this do" explanation behind the ? button.
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { panel } from '../state';
import { commit } from '../../../project/store';
import { Icon } from './icons';

export function Sheet({ title, help, children, onDone }: { title: string; help: string; children: ComponentChildren; onDone?: () => void }) {
  const [showHelp, setShowHelp] = useState(false);
  const close = onDone ?? (() => { commit(); panel.value = null; });
  return (
    <div class="sheet" role="dialog" aria-label={title}>
      <header class="sheet-head">
        <h2>{title}</h2>
        <button class={`icon-btn ${showHelp ? 'on' : ''}`} aria-label="הסבר" aria-expanded={showHelp} onClick={() => setShowHelp(!showHelp)}>
          <Icon name="help" size={20} />
        </button>
        <span class="grow" />
        <button class="done" aria-label="סיום" onClick={close}><Icon name="check" size={24} /></button>
      </header>
      {showHelp && <p class="sheet-help">{help}</p>}
      <div class="sheet-body">{children}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step, format, onInput }: {
  label: string; value: number; min: number; max: number; step: number;
  format: (v: number) => string; onInput: (v: number) => void;
}) {
  return (
    <label class="slider">
      <span class="slider-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} dir="ltr"
        onInput={(e) => onInput(Number((e.target as HTMLInputElement).value))}
        onChange={() => commit()} />
      <output>{format(value)}</output>
    </label>
  );
}

export function Chips<T extends string | number>({ items, value, onPick }: {
  items: { id: T; label: string; style?: Record<string, string> }[]; value: T; onPick: (v: T) => void;
}) {
  return (
    <div class="chips">
      {items.map((it) => (
        <button key={String(it.id)} class={`chip ${it.id === value ? 'on' : ''}`} style={it.style} aria-pressed={it.id === value} onClick={() => onPick(it.id)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}
