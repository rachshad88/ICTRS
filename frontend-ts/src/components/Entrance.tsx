import { useCallback, useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import { curtainRevealDelay, type Kind } from './PageCurtain';

// Shared pieces for the public pages' entrances (sign in, sign up, guide). Each page plays its
// own entrance after its transition opens; these hold the timing and the two text effects.

/**
 * Seconds the page's entrance should wait: until its page curtain opens, until the sign-out
 * screen fades (login only), or 0 on a direct visit. Fixed at mount.
 */
export function useRevealDelay(kind: Kind): number {
  const [delay] = useState(() => {
    if (kind === 'login' && document.querySelector('.lo-root')) return 0.25;
    return curtainRevealDelay(kind);
  });
  return delay;
}

// Lowercase and a few symbols give narrow letters many glyphs to choose from at full size.
const GLYPHS = [...'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnopqrstuvwxyz0123456789#%&*!?/+=<>$@'];
// Glyph size relative to the letter; must match font-size in .dc-glyph (login-desktop.css).
const GLYPH_SCALE = 0.86;
// Space kept between a glyph and its neighbours, as a share of the letter's font size.
const GLYPH_GAP = 0.06;


let measureCtx: CanvasRenderingContext2D | null = null;
const glyphWidthCache = new Map<string, Map<string, number>>();
function glyphWidths(font: string): Map<string, number> | null {
  let widths = glyphWidthCache.get(font);
  if (!widths) {
    measureCtx ??= document.createElement('canvas').getContext('2d');
    if (!measureCtx) return null;
    measureCtx.font = font;
    widths = new Map(GLYPHS.map((g) => [g, measureCtx!.measureText(g).width]));
    glyphWidthCache.set(font, widths);
  }
  return widths;
}

const pickAny = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * A random glyph for each letter that fits inside the letter's own width with a gap to spare, so
 * a wide glyph (M, W, #) never runs into its neighbours over a narrow letter (l, i). Every glyph
 * shows at full size; a letter too narrow for any of them stays blank while scrambling. A letter
 * avoids its own last few glyphs and the one beside it, so thin letters rotate through the few
 * glyphs that fit them instead of repeating one, and runs like "111" don't appear. Keyed by the
 * letter's index in the text.
 */
function pickGlyphs(root: HTMLElement, recent: Record<number, string>[]): Record<number, string> {
  const picks: Record<number, string> = {};
  const letters = root.querySelectorAll<HTMLElement>('.dc-ch');
  if (!letters.length) return picks;
  const cs = getComputedStyle(letters[0]);
  const size = parseFloat(cs.fontSize);
  const widths = glyphWidths(`${cs.fontStyle} ${cs.fontWeight} ${size * GLYPH_SCALE}px ${cs.fontFamily}`);
  let left = '';
  letters.forEach((el) => {
    const i = Number(el.dataset.i);
    if (!widths) {
      picks[i] = pickAny(GLYPHS);
      return;
    }
    const room = el.getBoundingClientRect().width - size * GLYPH_GAP;
    const width = (g: string) => widths.get(g) ?? 0;
    const fits = GLYPHS.filter((g) => width(g) <= room);
    const fresh = fits.filter((g) => g !== left && !recent.some((frame) => frame[i] === g));
    // Nothing new fits (a thin letter that only one or two glyphs fit): blank for this frame.
    const g = fresh.length ? pickAny(fresh) : '';
    if (g) picks[i] = g;
    left = g;
  });
  return picks;
}

/**
 * Text that cracks its own code: every letter flickers through random glyphs, then locks in,
 * left to right, like tumblers falling into place. The real letters keep their space from the
 * start, so nothing shifts. Screen readers should get the text from an aria-label on the parent.
 * While `scrambling` is true (e.g. on hover) every letter keeps flickering; when it turns false the
 * letters lock in again. With `skipIntro` it starts decoded and only scrambles on request.
 */
export function DecodeText({
  text,
  delay,
  duration = 0.9,
  scrambling = false,
  skipIntro = false,
}: {
  text: string;
  delay: number;
  duration?: number;
  scrambling?: boolean;
  skipIntro?: boolean;
}) {
  const reduce = useReducedMotion();
  // Seconds since the decode started (negative before it); Infinity once every letter is locked.
  const [elapsed, setElapsed] = useState(reduce || skipIntro ? Infinity : -1);
  const raf = useRef(0);
  const wasScrambling = useRef(false);
  const root = useRef<HTMLSpanElement>(null);
  const [picks, setPicks] = useState<Record<number, string>>({});
  const recentPicks = useRef<Record<number, string>[]>([]);
  // One scramble frame: move the clock and re-roll every glyph.
  const step = useCallback((e: number) => {
    setElapsed(e);
    if (!root.current) return;
    const next = pickGlyphs(root.current, recentPicks.current);
    recentPicks.current = [next, ...recentPicks.current].slice(0, 3);
    setPicks(next);
  }, []);

  const play = useCallback(
    (wait: number) => {
      cancelAnimationFrame(raf.current);
      const start = performance.now() + wait * 1000;
      let last = 0;
      raf.current = requestAnimationFrame(function tick(now) {
        const e = (now - start) / 1000;
        if (e > duration + 0.05) {
          setElapsed(Infinity);
          return;
        }
        // About 20 changes a second: fast enough to read as scrambling, slow enough to see.
        if (now - last > 50) {
          last = now;
          step(e);
        }
        raf.current = requestAnimationFrame(tick);
      });
    },
    [duration, step],
  );

  useEffect(() => {
    if (reduce || skipIntro) return;
    play(delay);
    return () => cancelAnimationFrame(raf.current);
  }, [delay, reduce, skipIntro, play]);

  // Scramble for as long as asked (a new negative value each tick re-rolls the glyphs), then decode.
  useEffect(() => {
    if (reduce) return;
    if (scrambling) {
      cancelAnimationFrame(raf.current);
      let last = 0;
      raf.current = requestAnimationFrame(function tick(now) {
        if (now - last > 50) {
          last = now;
          step(-now);
        }
        raf.current = requestAnimationFrame(tick);
      });
    } else if (wasScrambling.current) {
      play(0);
    }
    wasScrambling.current = scrambling;
  }, [scrambling]); // eslint-disable-line react-hooks/exhaustive-deps

  const chars = [...text];
  const last = Math.max(1, chars.length - 1);
  return (
    <span ref={root}>
      {chars.map((ch, i) => {
        if (ch === ' ') return ' ';
        // The first quarter is pure scramble; then the letters lock one after another.
        const lockAt = duration * (0.25 + 0.75 * (i / last));
        const locked = elapsed >= lockAt;
        return (
          <span key={i} data-i={i} className={`dc-ch ${locked ? 'is-locked' : ''}`} aria-hidden="true">
            {ch}
            {!locked && picks[i] && <span className="dc-glyph">{picks[i]}</span>}
          </span>
        );
      })}
    </span>
  );
}

/** A number that counts from `from` to `to` once its delay has passed. */
export function CountUp({ from, to, delay, duration = 1 }: { from: number; to: number; delay: number; duration?: number }) {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? to : from);

  useEffect(() => {
    if (reduce) return;
    const controls = animate(from, to, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setValue(Math.round(v)),
    });
    return () => controls.stop();
  }, [from, to, delay, duration, reduce]);

  return <>{value}</>;
}
