import { useEffect, useRef, useState } from "react";

/* Respect the OS "reduce motion" setting — accessibility + no nausea. */
const reduce = typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/*
 * CountUp — animates a number from 0 to `value` on mount.
 * `format` turns the running number into the displayed string (₹, %, commas…).
 */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString(), duration = 1000 }) {
  const [n, setN] = useState(reduce ? value : 0);
  const raf = useRef(0);

  useEffect(() => {
    if (reduce) { setN(value); return; }
    const start = performance.now();
    const tick = (t) => {
      const p = Math.min((t - start) / duration, 1);
      // easeOutCubic — fast then gently settles
      const eased = 1 - Math.pow(1 - p, 3);
      setN(value * eased);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration]);

  return <>{format(n)}</>;
}

/*
 * Reveal — fades + slides its children in on mount. `index` staggers a group so
 * items cascade instead of appearing all at once.
 */
export function Reveal({ children, index = 0, step = 70, className = "", style = {} }) {
  if (reduce) return <div className={className} style={style}>{children}</div>;
  return (
    <div
      className={`reveal ${className}`}
      style={{ ...style, animationDelay: `${index * step}ms` }}
    >
      {children}
    </div>
  );
}

/* Skeleton — a shimmering placeholder shown while data loads. */
export function Skeleton({ w = "100%", h = 16, r = 6, style = {} }) {
  return <span className="skeleton" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

export const prefersReducedMotion = reduce;
