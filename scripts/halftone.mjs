// Generates the halftone masks in public/. Run: node scripts/halftone.mjs
import { writeFileSync } from "node:fs";

/** Dots on a staggered grid, sized by tone(x, y) in 0..1. Grouped by radius to keep files small. */
function halftone({ width, height, pitch, tone, levels = 12, file, attrs = "" }) {
  const groups = Array.from({ length: levels + 1 }, () => "");
  for (let row = 0, y = pitch / 4; y < height; row++, y += pitch / 2) {
    for (let x = pitch / 4 + (row % 2) * (pitch / 2); x < width; x += pitch) {
      const level = Math.round(Math.min(1, Math.max(0, tone(x, y))) * levels);
      if (level) groups[level] += `M${+x.toFixed(1)} ${+y.toFixed(1)}h0`;
    }
  }
  const max = pitch * 0.68;
  const paths = groups.map((d, i) => d && `<path stroke-width="${((i / levels) * max).toFixed(2)}" d="${d}"/>`).join("");
  writeFileSync(
    new URL(`../public/${file}`, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" ${attrs}><g stroke="#000" stroke-linecap="round" fill="none">${paths}</g></svg>`,
  );
}

// Page backdrop: folded light, heavy in the top right and bottom left, empty through the middle.
halftone({
  width: 1600,
  height: 1000,
  pitch: 18,
  file: "halftone-field.svg",
  attrs: 'preserveAspectRatio="xMidYMid slice"',
  tone: (x, y) => {
    const u = x / 1600;
    const v = y / 1000;
    const fold = 0.5 + 0.5 * Math.sin(u * 7 + Math.sin(v * 5 + u * 3) * 1.6 - v * 4);
    const edge = Math.abs(u - v * 0.9 - 0.02) * 1.6 - 0.46;
    return edge * (0.35 + 0.65 * fold);
  },
});

// Tile for bars: dots grow toward the bottom edge.
halftone({
  width: 8,
  height: 96,
  pitch: 8,
  file: "halftone-fade.svg",
  attrs: 'width="8" height="96"',
  tone: (_, y) => (y / 96) ** 1.3,
});

// Small prints for panels and cards. Shapes are signed distances: negative is inside.
const box = (x, y, cx, cy, w, h, r = 8) => {
  const dx = Math.abs(x - cx) - w / 2 + r;
  const dy = Math.abs(y - cy) - h / 2 + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
};
const print = (file, width, height, tone) =>
  halftone({ width, height, pitch: 4.4, file, tone, levels: 8, attrs: `width="${width}" height="${height}"` });

print("print-sheets.svg", 112, 112, (x, y) => {
  const front = box(x, y, 48, 60, 64, 84);
  if (front < 0) {
    if (Math.abs(x - 40) < 20 && [38, 60, 72, 84].some((line) => Math.abs(y - line) < 2.4)) return 1;
    return 0.2 + 0.25 * (y / 112);
  }
  if (front < 4) return 0;
  if (box(x, y, 60, 54, 64, 84) < 0) return 0.7;
  return box(x, y, 72, 48, 64, 84) < 0 && box(x, y, 60, 54, 64, 84) > 4 ? 0.4 : 0;
});

print("print-sphere.svg", 112, 112, (x, y) => {
  const u = (x - 56) / 46;
  const v = (y - 56) / 46;
  const d = u * u + v * v;
  if (d > 1) return 0;
  return 0.95 - 0.95 * Math.max(0, -0.5 * u - 0.6 * v + 0.62 * Math.sqrt(1 - d));
});

print("print-alert.svg", 112, 112, (x, y) => {
  const half = (y - 12) * 0.56;
  if (y < 14 || y > 98 || Math.abs(x - 56) > half) return 0;
  if (Math.abs(x - 56) < 5 && ((y > 40 && y < 72) || (y > 79 && y < 89))) return 0;
  return 0.35 + 0.6 * (y / 112);
});

print("print-folder.svg", 120, 84, (x, y) => {
  const front = box(x, y, 60, 50, 116, 64);
  if (front < 0) return 0.34 + 0.62 * ((y - 18) / 64) ** 1.6;
  if (front < 3) return 0;
  return box(x, y, 30, 26, 52, 48) < 0 || box(x, y, 60, 34, 112, 44) < 0 ? 0.6 : 0;
});
