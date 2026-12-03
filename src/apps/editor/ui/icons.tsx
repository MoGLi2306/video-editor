// Original line icons (24x24, stroke). Keep them simple and consistent.
const P: Record<string, string> = {
  add: 'M12 5v14M5 12h14',
  text: 'M5 6h14M12 6v13M9 19h6',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  mic: 'M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v3',
  filter: 'M12 3a9 9 0 1 0 0 18V3zM12 3a9 9 0 0 1 0 18',
  split: 'M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4',
  speed: 'M12 20a8 8 0 1 1 8-8M12 12l4-4',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  frame: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z',
  duplicate: 'M8 8h11v11H8zM5 16V5h11',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  style: 'M4 20l6-16 6 16M6.5 14h7M17 4v8',
  anim: 'M4 12h3l2-6 4 12 2-6h5',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3',
  close: 'M6 6l12 12M18 6L6 18',
  help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.5',
  export: 'M12 4v11M7 9l5-5 5 5M5 20h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  captions: 'M3 6h18v12H3zM7 11h4M13 11h4M7 14h7M16 14h1',
  voice: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2',
  magic: 'M4 20L14 10M15 4v3M19 8h3M13.5 6.5l2 2M18 3l1 1M20 13l1 1',
  chat: 'M4 5h16v11H9l-5 4z',
  motion: 'M4 12h10M10 8l4 4-4 4M17 5v14M20 8v8',
  sparkle: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3',
  layer: 'M3 5h13v10H3zM10 11h11v8H10z',
  adjust: 'M5 4v16M12 4v16M19 4v16M3 9h4M10 15h4M17 7h4',
  silence: 'M3 12h3l2-5 2 10 2-5h2M16 9l5 6M21 9l-5 6',
  beat: 'M4 18V9M9 18V5M14 18v-6M19 18V8M3 21h18',
  freeze: 'M12 3v18M5 7l14 10M19 7L5 17',
  sfx: 'M4 10v4h3l5 4V6L7 10zM16 8l4-3M16 12h5M16 16l4 3',
  mirror: 'M12 3v18M9 7L4 17h5zM15 7l5 10h-5z',
  replace: 'M4 8h12l-3-3M20 16H8l3 3',
  reverse: 'M20 8H7l4-4M7 8l4 4M4 16h13l-4-4M17 16l-4 4',
  template: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  keyframe: 'M12 4l6 8-6 8-6-8zM12 9v6',
  denoise: 'M4 12h2l2-5 2 10 2-5h1M16 7l4 4M20 7l-4 4M15 17h6',
  extract: 'M3 6h18v6H3zM6 16v2M9 15v4M12 14v6M15 15v4M18 16v2',
};

export function Icon({ name, size = 24 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={P[name] ?? ''} />
    </svg>
  );
}
