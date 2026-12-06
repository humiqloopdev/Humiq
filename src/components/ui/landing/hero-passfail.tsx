// src/components/ui/landing/hero-passfail.tsx
// A small looping animation for the hero. One candidate at a time travels from step 01 to step 02 with no verdict
// ("travel"), then carries on from step 02 to step 03 where it is marked PASSED or FAIL ("result"). The two pieces share one
// clock, so the card hands over at step 02. "full" does the whole journey in a single strip (used on small screens).
// Pure CSS. With reduced motion it shows the finished picture.
import { ThumbsUp, X } from 'lucide-react';
import { Avatar, PEOPLE } from './assessment-funnel';

const CYCLE_S = 8; // first half: the passing candidate; second half: the failing one
const END = 'calc(100% - 38px)'; // the card is 40px wide

type Mode = 'travel' | 'result' | 'full';

/** Keyframes for one candidate whose turn starts at `o` percent of the cycle (0 for the pass, 50 for the fail). */
function frames(o: number) {
  const p = (n: number) => `${o + n}%`;
  const k = o === 0 ? 'a' : 'b';
  return `
@keyframes hp-t${k} { 0%, 100% { left: 0; opacity: 0 } ${p(0)} { left: 0; opacity: 0 } ${p(2)} { left: 0; opacity: 1 } ${p(20)} { left: ${END}; opacity: 1 } ${p(22)} { left: ${END}; opacity: 0 } }
@keyframes hp-r${k} { 0%, 100% { left: 0; opacity: 0 } ${p(22)} { left: 0; opacity: 0 } ${p(23)} { left: 0; opacity: 1 } ${p(40)} { left: ${END}; opacity: 1 } ${p(47)} { left: ${END}; opacity: 1 } ${p(50)} { left: ${END}; opacity: 0 } }
@keyframes hp-rl${k} { 0%, 100% { opacity: 0; transform: scale(.6) } ${p(40)} { opacity: 0; transform: scale(.6) } ${p(43)} { opacity: 1; transform: scale(1.12) } ${p(46)} { opacity: 1; transform: scale(1) } ${p(47)} { opacity: 1 } ${p(50)} { opacity: 0 } }
@keyframes hp-f${k} { 0%, 100% { left: 0; opacity: 0 } ${p(0)} { left: 0; opacity: 0 } ${p(2)} { left: 0; opacity: 1 } ${p(26)} { left: ${END}; opacity: 1 } ${p(44)} { left: ${END}; opacity: 1 } ${p(47)} { left: ${END}; opacity: 0 } }
@keyframes hp-fl${k} { 0%, 100% { opacity: 0; transform: scale(.6) } ${p(26)} { opacity: 0; transform: scale(.6) } ${p(31)} { opacity: 1; transform: scale(1.12) } ${p(35)} { opacity: 1; transform: scale(1) } ${p(44)} { opacity: 1 } ${p(47)} { opacity: 0 } }`;
}

const CSS = `${frames(0)}${frames(50)}
@media (prefers-reduced-motion: reduce) {
  .hp-card { animation: none !important; opacity: 1 !important }
  .hp-travel { opacity: 0 !important }
  .hp-pass { left: calc(75% - 20px) !important }
  .hp-fail { left: calc(25% - 20px) !important }
  .hp-label { animation: none !important; opacity: 1 !important }
}
`;

function Card({ person, kind, mode }: { person: (typeof PEOPLE)[number]; kind: 'pass' | 'fail'; mode: Mode }) {
  const pass = kind === 'pass';
  const k = pass ? 'a' : 'b';
  const prefix = mode === 'travel' ? 'hp-t' : mode === 'result' ? 'hp-r' : 'hp-f';
  const labelPrefix = mode === 'result' ? 'hp-rl' : 'hp-fl';
  const showLabel = mode !== 'travel';
  return (
    <div className={`hp-card absolute top-[6px] h-[40px] w-[40px] opacity-0 ${mode === 'travel' ? 'hp-travel' : pass ? 'hp-pass' : 'hp-fail'}`}
      style={{ left: 0, animation: `${prefix}${k} ${CYCLE_S}s ease-in-out infinite` }} data-testid={`hero-${kind}-${mode}`}>
      <svg viewBox="-34 -34 68 68" className="h-full w-full" aria-hidden><Avatar p={person} /></svg>
      {showLabel && pass && (
        <span className="hp-label absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-navy opacity-0"
          style={{ animation: `${labelPrefix}${k} ${CYCLE_S}s ease-in-out infinite` }}><ThumbsUp size={12} fill="currentColor" /></span>
      )}
      {showLabel && (
        <span className={`hp-label absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded px-1.5 text-[9px] font-extrabold leading-[14px] tracking-wide text-white opacity-0 ${pass ? 'bg-emerald-500' : 'bg-red-500'}`}
          style={{ animation: `${labelPrefix}${k} ${CYCLE_S}s ease-in-out infinite` }}>
          {pass ? 'PASSED' : <span className="inline-flex items-center gap-px"><X size={8} strokeWidth={4} />FAIL</span>}
        </span>
      )}
    </div>
  );
}

/** Fills the width it is given, so the card can travel the whole gap between two steps. */
export function HeroPassFail({ mode = 'full', className = '' }: { mode?: Mode; className?: string }) {
  return (
    <div className={`relative h-[4.25rem] w-full ${className}`} role="img" data-testid={`hero-passfail-${mode}`}
      aria-label={mode === 'travel' ? 'Candidates move from step one to step two' : mode === 'result' ? 'Candidates move from step two to step three and are marked passed or failed' : 'Candidates move between the steps and are marked passed or failed'}>
      <style>{CSS}</style>
      <span className="absolute inset-x-0 top-[26px] border-t-2 border-dashed border-green/55" aria-hidden />
      <Card person={PEOPLE[2]} kind="pass" mode={mode} />
      <Card person={PEOPLE[0]} kind="fail" mode={mode} />
    </div>
  );
}
