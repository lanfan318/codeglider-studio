// Hand-drawn red-pen strokes for the ink atlas (canvas 2D). Every stroke is seeded, so redraws are stable.
import { mulberry32 } from '../../analysis/hash';

export const PEN_FONT = '"Segoe Print", "Ink Free", "Bradley Hand", "Comic Sans MS", cursive';

type Ctx = CanvasRenderingContext2D;

function pen(ctx: Ctx, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.9;
}

/** Ellipse with a 3rd-harmonic wobble; start and end overlap by 12 degrees like a real pen loop. */
export function penCircle(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, width: number, seed: number): void {
  const rng = mulberry32(seed);
  const phase = rng() * Math.PI * 2;
  const wob = 0.06 + 0.05 * rng();
  const start = rng() * Math.PI * 2;
  const sweep = Math.PI * 2 + (12 * Math.PI) / 180;
  ctx.save();
  pen(ctx, color, width);
  ctx.beginPath();
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const a = start + (sweep * i) / N;
    const k = 1 + wob * Math.sin(3 * a + phase) + 0.04 * (i / N);
    const x = cx + Math.cos(a) * rx * k;
    const y = cy + Math.sin(a) * ry * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Wavy underline: amplitude 2 px, period 6 px. */
export function penWave(ctx: Ctx, x0: number, x1: number, y: number, color: string, width: number): void {
  ctx.save();
  pen(ctx, color, width);
  ctx.beginPath();
  for (let x = x0; x <= x1; x += 1) {
    const yy = y + 2 * Math.sin(((x - x0) / 6) * Math.PI * 2);
    if (x === x0) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();
  ctx.restore();
}

export function penStrike(ctx: Ctx, x0: number, x1: number, y: number, color: string, width: number): void {
  ctx.save();
  pen(ctx, color, width);
  ctx.beginPath();
  ctx.moveTo(x0 - 2, y + 1);
  ctx.quadraticCurveTo((x0 + x1) / 2, y - 2, x1 + 2, y);
  ctx.stroke();
  ctx.restore();
}

export function penCaret(ctx: Ctx, x: number, y: number, color: string, width: number): void {
  ctx.save();
  pen(ctx, color, width);
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 6);
  ctx.lineTo(x, y);
  ctx.lineTo(x + 4, y + 6);
  ctx.stroke();
  ctx.restore();
}

export function penBracket(ctx: Ctx, x: number, y0: number, y1: number, color: string, width: number): void {
  ctx.save();
  pen(ctx, color, width);
  ctx.beginPath();
  ctx.moveTo(x + 5, y0);
  ctx.quadraticCurveTo(x - 2, y0, x, (y0 + y1) / 2);
  ctx.quadraticCurveTo(x - 2, y1, x + 5, y1);
  ctx.stroke();
  ctx.restore();
}

/** Curved arrow with an open head pointing at (x1, y1). */
export function penArrow(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, color: string, width: number): void {
  ctx.save();
  pen(ctx, color, width);
  const mx = (x0 + x1) / 2 + (y1 - y0) * 0.25;
  const my = (y0 + y1) / 2 - (x1 - x0) * 0.25;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.stroke();
  const a = Math.atan2(y1 - my, x1 - mx);
  const head = 7 + width;
  ctx.beginPath();
  ctx.moveTo(x1 - head * Math.cos(a - 0.45), y1 - head * Math.sin(a - 0.45));
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(a + 0.45), y1 - head * Math.sin(a + 0.45));
  ctx.stroke();
  ctx.restore();
}

export function penNote(ctx: Ctx, text: string, x: number, y: number, size: number, color: string, rot: number, underline = false): number {
  ctx.save();
  pen(ctx, color, Math.max(1.5, size / 10));
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.font = `bold ${size}px ${PEN_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, 0, 0);
  const w = ctx.measureText(text).width;
  if (underline) {
    ctx.beginPath();
    ctx.moveTo(-2, size * 0.25);
    ctx.quadraticCurveTo(w / 2, size * 0.42, w + 3, size * 0.18);
    ctx.stroke();
  }
  ctx.restore();
  return w;
}

/** Grade stamp: double hand-drawn circle with the letter. */
export function gradeStamp(ctx: Ctx, cx: number, cy: number, r: number, letter: string, color: string, seed: number): void {
  penCircle(ctx, cx, cy, r, r * 0.94, color, Math.max(3, r / 9), seed);
  penCircle(ctx, cx + 1, cy - 1, r * 0.86, r * 0.82, color, Math.max(1.5, r / 22), seed + 7);
  ctx.save();
  pen(ctx, color, 2);
  ctx.font = `bold ${Math.round(r * 1.25)}px ${PEN_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(cx, cy + r * 0.06);
  ctx.rotate(-0.12);
  ctx.fillText(letter, 0, 0);
  ctx.restore();
}

/** Short teacher notes per rule. English defaults; the studio swaps in the active language via `setRuleNotes`. */
export const RULE_NOTES: Record<string, string> = {
  S1: 'Nest!',
  S2: 'Too twisty!',
  S3: 'Too long!',
  S4: 'Params?',
  S5: '∞?',
  S6: 'elif x5?',
  S7: 'Syntax!',
  M1: 'Wrap me!',
  M2: 'Split it!',
  M3: 'Copy-paste!',
  M4: 'Global!',
  M5: 'God class!',
  M6: 'main?',
  N1: 'Style?',
  N2: 'Name?',
  N3: 'Name?!',
  N4: 'Shadow!',
  N5: 'Mixed!',
  N6: 'Too long',
  R1: 'Long line',
  R2: 'Space!',
  R3: 'Indent!',
  R4: 'Comment?',
  R6: 'trailing',
  R7: 'Mess!!!',
  H1: 'print?',
  H2: 'Magic #',
  H3: 'TODO',
  H4: 'Unused',
  H5: 'Danger!',
  H6: 'Bug!',
  H7: '===?',
  H8: 'import *',
  H9: 'Dead!',
  'G-1': 'Bug!',
  'G-2': 'Swallowed!',
  'G-3': 'any?',
  'G-4': 'await?',
};

/** Replaces the red-pen phrases (language switch). Unknown rules keep their current note. */
export function setRuleNotes(notes: Record<string, string>): void {
  Object.assign(RULE_NOTES, notes);
}