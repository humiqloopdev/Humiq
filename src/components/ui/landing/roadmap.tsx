// src/components/ui/landing/roadmap.tsx
// Roadmap-style walkthrough: one winding road runs from START to FINISH with a milestone and a stage card at every stop.
// A single person icon travels the road. It follows the cursor while the cursor is over the road, and the scroll position
// otherwise (so touch screens work). With reduced motion it jumps instead of gliding.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Flag } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface RoadStop {
  title: string;
  body: string;
  tags: string[];
  icon: LucideIcon;
  image: string;
  /** What the browser frame's address label says, e.g. "Employer · AI Dashboard". */
  screen: string;
}

const ROAD = '#22384F';
const ROAD_EDGE = '#172A3D';
/** The icon stops this far short of the START and FINISH flags, so it never covers their labels. */
export const RIDER_PAD = 52;

function BrowserFrame({ src, alt, label }: { src: string; alt: string; label: string }) {
  return (
    <figure className="mt-3 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md">
      <div className="flex items-center gap-2 border-b border-gray-200 bg-gray-100 px-3 py-2">
        <span className="flex gap-1.5" aria-hidden><i className="h-2 w-2 rounded-full bg-red-400" /><i className="h-2 w-2 rounded-full bg-amber-400" /><i className="h-2 w-2 rounded-full bg-green" /></span>
        <figcaption className="mx-auto truncate rounded-md bg-white px-3 py-0.5 text-[10px] font-medium text-gray-500">{label}</figcaption>
        <span className="w-8" aria-hidden />
      </div>
      <img src={src} alt={alt} width={1440} height={900} loading="lazy" decoding="async" className="block h-auto w-full bg-gray-50" />
    </figure>
  );
}

function StopCard({ stop, index, total }: { stop: RoadStop; index: number; total: number }) {
  const [open, setOpen] = useState(false);
  const id = `stop-screen-${index}`;
  return (
    <article className="w-full rounded-2xl border border-gray-100 bg-white p-5 shadow-card md:max-w-[400px]">
      <div className="text-xs font-bold uppercase tracking-wider text-gray-400 tabular-nums">Step {index + 1} of {total}</div>
      <h3 className="mt-1 font-display text-lg font-extrabold leading-snug text-navy [text-wrap:balance]">{stop.title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{stop.body}</p>
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Highlights">
        {stop.tags.map((t) => <li key={t} className="rounded-full bg-green-xlt px-2.5 py-0.5 text-xs font-bold text-green-dk">{t}</li>)}
      </ul>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className="mt-3 inline-flex cursor-pointer items-center gap-1 py-1 text-[13px] font-bold text-navy focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green">
        {open ? 'Hide preview' : 'Preview this screen'}<ChevronRight size={14} className={cn('transition-transform', open && 'rotate-90')} aria-hidden />
      </button>
      <div id={id} hidden={!open}>
        {open && <BrowserFrame src={stop.image} alt={`${stop.screen}: ${stop.title}`} label={stop.screen} />}
      </div>
    </article>
  );
}

export function Roadmap({ stops, start, finish }: { stops: RoadStop[]; start: string; finish: string }) {
  const road = useRef<HTMLDivElement>(null);
  const startFlag = useRef<HTMLSpanElement>(null);
  const finishFlag = useRef<HTMLSpanElement>(null);
  const pins = useRef<(HTMLButtonElement | null)[]>([]);
  const edge = useRef<SVGPathElement>(null);
  const tar = useRef<SVGPathElement>(null);
  const dash = useRef<SVGPathElement>(null);
  const rider = useRef<SVGGElement>(null);

  // Everything the animation loop needs lives in refs, so moving the icon never re-renders the page.
  const samples = useRef<[number, number][]>([]);
  const total = useRef(0);
  const pinYs = useRef<number[]>([]);
  const L = useRef(0);
  const target = useRef(0);
  const pointerY = useRef<number | null>(null);
  const [passed, setPassed] = useState(0);
  const passedRef = useRef(0);

  const lengthForY = useCallback((y: number) => {
    const s = samples.current;
    const lo = Math.min(RIDER_PAD, total.current / 2), hi = Math.max(total.current - RIDER_PAD, total.current / 2);
    let len = total.current;
    if (!s.length || y <= s[0][1]) len = 0;
    else for (let i = 1; i < s.length; i += 1) if (s[i][1] >= y) { len = s[i][0]; break; }
    return Math.min(hi, Math.max(lo, len));
  }, []);

  const retarget = useCallback(() => {
    const el = road.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    // The cursor when it is on the road, otherwise the middle of the screen (the road only runs downward).
    const y = pointerY.current !== null ? pointerY.current - top : window.innerHeight * 0.5 - top;
    target.current = lengthForY(y);
  }, [lengthForY]);

  const place = useCallback(() => {
    const t = tar.current;
    if (!t || !total.current || typeof t.getPointAtLength !== 'function') return;
    const pt = t.getPointAtLength(L.current);
    rider.current?.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
    const n = pinYs.current.filter((y) => pt.y >= y - 1).length;
    if (n !== passedRef.current) { passedRef.current = n; setPassed(n); }
  }, []);

  /** Draws the road through START, every milestone and FINISH, and samples it so a height can be turned into a distance. */
  const draw = useCallback(() => {
    const box = road.current?.getBoundingClientRect();
    const t = tar.current;
    if (!box || !t || !startFlag.current || !finishFlag.current || typeof t.getTotalLength !== 'function') return;
    const centre = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top] as const; };
    const pts = [centre(startFlag.current), ...pins.current.filter((p): p is HTMLButtonElement => !!p).map(centre), centre(finishFlag.current)];
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1], b = pts[i], m = (b[1] - a[1]) / 2;
      d += ` C${a[0]} ${a[1] + m} ${b[0]} ${b[1] - m} ${b[0]} ${b[1]}`;
    }
    [edge, tar, dash].forEach((r) => r.current?.setAttribute('d', d));
    total.current = t.getTotalLength();
    samples.current = Array.from({ length: 241 }, (_, i) => { const l = (total.current * i) / 240; return [l, t.getPointAtLength(l).y] as [number, number]; });
    pinYs.current = pts.slice(1, -1).map((p) => p[1]);
    retarget();
    place();
  }, [retarget, place]);

  // A new journey starts again at START and glides to wherever the cursor or scroll position says.
  useLayoutEffect(() => { L.current = RIDER_PAD; target.current = RIDER_PAD; passedRef.current = 0; setPassed(0); draw(); }, [draw, stops]);

  useEffect(() => {
    const el = road.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => draw()) : null;
    ro?.observe(el);
    const onScroll = () => { if (pointerY.current === null) retarget(); };
    window.addEventListener('resize', draw);
    window.addEventListener('scroll', onScroll, { passive: true });
    void document.fonts?.ready?.then(draw);

    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const tick = () => {
      const diff = target.current - L.current;
      L.current = reduced || Math.abs(diff) < 0.4 ? target.current : L.current + diff * 0.14;
      place();
      raf = requestAnimationFrame(tick);
    };
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tick);
    return () => { ro?.disconnect(); window.removeEventListener('resize', draw); window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, [draw, retarget, place]);

  const side = (i: number) => (i % 2 === 0 ? 'left' : 'right');

  return (
    <div ref={road} className="relative mt-8" data-testid="roadmap"
      onPointerMove={(e) => { if (e.pointerType !== 'touch' && Number.isFinite(e.clientY)) { pointerY.current = e.clientY; retarget(); } }}
      onPointerLeave={() => { pointerY.current = null; retarget(); }}>
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <path ref={edge} fill="none" stroke={ROAD_EDGE} strokeWidth={46} strokeLinecap="round" />
        <path ref={tar} fill="none" stroke={ROAD} strokeWidth={38} strokeLinecap="round" />
        <path ref={dash} fill="none" stroke="#F2F6FA" strokeWidth={3} strokeLinecap="round" strokeDasharray="2 14" opacity={0.8} />
      </svg>

      <ol className="relative m-0 list-none p-0">
        <li className="grid min-h-[110px] grid-cols-[76px_1fr] items-center md:grid-cols-[1fr_260px_1fr]">
          <span ref={startFlag} className="z-20 col-span-2 inline-flex items-center gap-2 justify-self-start rounded-full bg-navy px-4 py-3 font-display text-[13px] font-extrabold tracking-[.14em] text-white shadow-card md:col-span-1 md:col-start-2 md:justify-self-center">
            <Flag size={16} aria-hidden />START
          </span>
          <span className="hidden max-w-[260px] text-sm text-gray-500 md:col-start-3 md:block">{start}</span>
        </li>

        {stops.map((s, i) => {
          const Icon = s.icon;
          const left = side(i) === 'left';
          return (
            <li key={s.title} className="grid grid-cols-[76px_1fr] items-center py-4 md:min-h-[210px] md:grid-cols-[1fr_260px_1fr] md:py-0">
              <button ref={(el) => { pins.current[i] = el; }} type="button" aria-label={`Step ${i + 1}: ${s.title}`} data-passed={i < passed}
                className={cn(
                  'relative z-10 col-start-1 row-start-1 grid h-[54px] w-[54px] cursor-pointer place-items-center rounded-full border-4 border-green p-0 shadow-card transition-colors md:col-start-2 md:h-[62px] md:w-[62px]',
                  'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-green',
                  i < passed ? 'bg-green text-white' : 'bg-white text-green',
                  left ? 'justify-self-start md:ml-7' : 'ml-3.5 justify-self-start md:ml-0 md:mr-7 md:justify-self-end',
                )}>
                <Icon size={24} aria-hidden />
                <span className="absolute -left-2.5 -top-2.5 grid h-[26px] min-w-[26px] place-items-center rounded-full bg-navy px-1.5 text-[13px] font-bold tabular-nums text-white">{i + 1}</span>
              </button>
              <div className={cn('col-start-2 row-start-1', left ? 'md:col-start-1 md:justify-self-end' : 'md:col-start-3 md:justify-self-start')}>
                <StopCard stop={s} index={i} total={stops.length} />
              </div>
            </li>
          );
        })}

        <li className="grid min-h-[110px] grid-cols-[76px_1fr] items-center md:grid-cols-[1fr_260px_1fr]">
          <span ref={finishFlag} className="z-20 col-span-2 inline-flex items-center gap-2 justify-self-start rounded-full bg-green px-4 py-3 font-display text-[13px] font-extrabold tracking-[.14em] text-white shadow-card md:col-span-1 md:col-start-2 md:justify-self-center">
            <span className="h-[18px] w-[18px] rounded-[3px] border border-navy" style={{ background: 'conic-gradient(#14263B 25%, #fff 0 50%, #14263B 0 75%, #fff 0)', backgroundSize: '9px 9px' }} aria-hidden />FINISH
          </span>
          <span className="hidden max-w-[260px] text-sm text-gray-500 md:col-start-3 md:block">{finish}</span>
        </li>
      </ol>

      {/* The travelling icon sits above the milestones so it is never hidden behind one */}
      <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible" aria-hidden>
        <g ref={rider} transform="translate(-100 -100)" data-testid="roadmap-rider">
          <circle r={38} fill="#1D9E75" opacity={0.22} />
          <circle r={27} fill="#fff" stroke="#1D9E75" strokeWidth={5} />
          <g transform="translate(-12 -12)"><path d="M12 4a4 4 0 100 8 4 4 0 000-8z M4 21a8 8 0 0116 0" fill="none" stroke="#1A3A5C" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></g>
        </g>
      </svg>
    </div>
  );
}

