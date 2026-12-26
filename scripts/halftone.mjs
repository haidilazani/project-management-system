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
