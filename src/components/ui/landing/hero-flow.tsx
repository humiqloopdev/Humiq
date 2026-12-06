// src/components/ui/landing/hero-flow.tsx
// The animated three-step strip shown in the hero: roles -> AI interviewer -> real-time reports,
// with a small candidate animation: it travels 01 -> 02, then 02 -> 03 where it is marked pass or fail.
// Pure CSS animation: the steps light up one after another.
import { BarChart3, Bot, Briefcase, Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { HeroPassFail } from './hero-passfail';

const STEPS: { n: string; title: string; sub: string; icon: ReactNode }[] = [
  { n: '01', title: 'Technical & Non-Technical Roles', sub: 'Any role, any level', icon: <Briefcase size={34} strokeWidth={1.8} /> },
  { n: '02', title: 'AI Real-Time Interviewer', sub: 'Adaptive questions', icon: <Bot size={34} strokeWidth={1.8} /> },
  { n: '03', title: 'Real-Time Reports', sub: 'Instant scores & insights', icon: <BarChart3 size={34} strokeWidth={1.8} /> },
];

const CYCLE_S = 6.4; // the highlight visits each step once per cycle

const CSS = `
@keyframes hf-step { 0%,4% { transform: translateY(0) scale(1); box-shadow: 0 0 0 0 rgba(29,158,117,0) } 8%,22% { transform: translateY(-4px) scale(1.06); box-shadow: 0 0 0 4px rgba(29,158,117,.14), 0 10px 22px rgba(29,158,117,.25) } 28%,100% { transform: translateY(0) scale(1); box-shadow: 0 0 0 0 rgba(29,158,117,0) } }
@keyframes hf-flow { from { left: 0; opacity: 0 } 10% { opacity: 1 } 90% { opacity: 1 } to { left: calc(100% - 6px); opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .hf-anim, .hf-anim * { animation: none !important } }
`;

export function HeroFlow() {
  return (
    <div className="hf-anim w-full rounded-3xl border border-gray-200 bg-white px-3 py-5 [@media(max-height:680px)]:py-3 sm:px-6 shadow-[0_1px_2px_rgba(20,38,59,.06),0_14px_40px_rgba(20,38,59,.10)]" data-testid="hero-flow">
      <style>{CSS}</style>
      <div className="mb-3 md:hidden"><HeroPassFail mode="full" className="mx-auto max-w-[14rem]" /></div>
      <ol className="grid grid-cols-2 gap-x-2 gap-y-6 md:grid-cols-3 md:gap-y-0">
        {STEPS.map((s, i) => (
          <li key={s.n} className="relative flex flex-col items-center text-center px-1">
            <span className="text-xs font-bold tracking-widest text-green">{s.n}</span>
            <div className="relative mt-2 flex h-[4.25rem] w-[4.25rem] items-center justify-center rounded-2xl border-[1.5px] border-green/45 bg-green-xlt text-green-dk"
                style={{ animation: `hf-step ${CYCLE_S}s ease-in-out ${i * (CYCLE_S / STEPS.length)}s infinite` }}>
                {s.icon}
                {i === STEPS.length - 1 && <span className="absolute -bottom-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-green text-white"><Check size={14} strokeWidth={3.5} /></span>}
              </div>
            <h3 className="mt-3 [@media(max-height:680px)]:mt-2 font-display text-sm sm:text-[0.95rem] font-extrabold leading-snug text-navy">{s.title}</h3>
            <p className="mt-0.5 text-[11px] text-gray-500 [@media(max-height:680px)]:hidden">{s.sub}</p>

            {i < STEPS.length - 1 && (
              <span className="pointer-events-none absolute left-[calc(50%+3rem)] top-[2.275rem] hidden w-[calc(100%-6rem)] md:block" aria-hidden>
                <HeroPassFail mode={i === 0 ? 'travel' : 'result'} />
                <b className="absolute -right-0.5 top-[19px] text-green text-sm leading-none">›</b>
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
