// Layers (picture-in-picture): where a layer goes, and drawing it with rounded corners and a border.
import type { Overlay } from '../../project/types';
import type { Ctx2D } from './effects';

/** Where a layer goes on a W×H canvas. */
export function overlayRect(o: Overlay, srcW: number, srcH: number, W: number, H: number) {
  const w = o.scale * W;
  const h = (w * srcH) / Math.max(1, srcW);
  return { x: o.x * W - w / 2, y: o.y * H - h / 2, w, h, r: o.round ? Math.min(w, h) * 0.12 : 0 };
}

/** Draws a layer (photo, video frame or anything drawable) with optional rounded corners and border. */
export function drawOverlay(g: Ctx2D, draw: (x: number, y: number, w: number, h: number) => void, rect: ReturnType<typeof overlayRect>, border: boolean, k: number) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 24 * k;
  g.fillStyle = '#000';
  path(g, rect);
  g.fill();
  g.shadowColor = 'transparent';
  g.clip();
  draw(rect.x, rect.y, rect.w, rect.h);
  g.restore();
  if (border) {
    g.save();
    g.lineWidth = 6 * k;
    g.strokeStyle = '#ffffff';
    path(g, rect);
    g.stroke();
    g.restore();
  }
}

function path(g: Ctx2D, r: { x: number; y: number; w: number; h: number; r: number }) {
  g.beginPath();
  if (r.r > 0) {
    g.moveTo(r.x + r.r, r.y);
    g.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.r);
    g.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, r.r);
    g.arcTo(r.x, r.y + r.h, r.x, r.y, r.r);
    g.arcTo(r.x, r.y, r.x + r.w, r.y, r.r);
    g.closePath();
  } else g.rect(r.x, r.y, r.w, r.h);
}
