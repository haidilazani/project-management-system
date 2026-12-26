"use client";

import { useEffect, useRef } from "react";

const RAMP = "   ..::-=+*#%@";
const FRAME_MS = 90;

/** Slow folds of light printed as characters. Decorative: hidden from assistive tech, still under reduced motion. */
export function AsciiField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLPreElement>(null);

  useEffect(() => {
    const pre = ref.current;
    if (!pre) return;

    let cols = 0;
    let rows = 0;
    const draw = (t: number) => {
      let out = "";
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const u = x * 0.042;
          const v = y * 0.09;
          const fold = Math.sin(u + Math.sin(v * 0.9 + t) * 1.7 + v * 0.6) + Math.sin(v * 1.3 - u * 0.5 - t * 0.7) * 0.7;
          const tone = Math.min(1, Math.max(0, (fold + 1.1) / 2.8));
          out += RAMP[Math.floor(tone * (RAMP.length - 1))];
        }
        out += "\n";
      }
      pre.textContent = out;
    };

    const measure = () => {
      pre.textContent = "0".repeat(100);
      const range = document.createRange();
      range.selectNodeContents(pre);
      const cellWidth = range.getBoundingClientRect().width / 100;
      const lineHeight = parseFloat(getComputedStyle(pre).lineHeight);
      cols = Math.ceil(pre.clientWidth / cellWidth) + 1;
      rows = Math.ceil(pre.clientHeight / lineHeight) + 1;
    };

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let last = 0;
    let frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      last = now;
      draw(now * 0.00016);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      if (motion.matches) draw(1);
      else frame = requestAnimationFrame(tick);
    };

    const observer = new ResizeObserver(() => {
      measure();
      draw(motion.matches ? 1 : performance.now() * 0.00016);
    });
    observer.observe(pre);
    motion.addEventListener("change", start);
    start();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener("change", start);
    };
  }, []);

  return (
    <pre
      ref={ref}
      aria-hidden
      className={`pointer-events-none overflow-hidden font-mono text-[13px] leading-[15px] select-none ${className}`}
    />
  );
}
