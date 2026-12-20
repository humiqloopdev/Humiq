// src/components/ui/candidate/interview-intro-tour.tsx
// First-time "How it works" tour for candidates: a dot travels along an H-shaped track (the Humiq mark) through the five
// stages of the platform, one screen per stage.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { markInterviewIntroSeen, safeNextPath } from '@/lib/interview-intro';
import { cn } from '@/lib/utils';

export interface IntroStep {
  stop: string;
  title: string;
  body: string;
}

export const INTRO_STEPS: IntroStep[] = [
  { stop: 'Welcome', title: 'Welcome to Humiq Loop', body: 'We are here to make your next interview simple, fair and fast.' },
  { stop: 'Apply', title: 'First, you apply to the jobs you want.', body: 'Pick a role, upload your resume and add your skills. Each application takes about two minutes.' },
  { stop: 'AI interview', title: 'Then you meet your AI interviewer.', body: 'It asks questions written for that role and listens to your answers by chat or voice. Plan about 20 minutes in one sitting. Each interview can be taken once.' },
  { stop: 'Scorecard', title: 'Right after, you get your AI scorecard.', body: 'See how you did on technical skills, communication, problem-solving, analytical thinking and domain knowledge, with your strengths and what to improve.' },
  { stop: 'Decision', title: 'A person makes the hiring decision.', body: 'The hiring team reviews your interview and scorecard. We notify you as soon as your application status changes.' },
];

/* ── The H track ─────────────────────────────────────────── */
// Route the dot follows: bottom-left -> up the left leg -> back down to the bar -> across -> up the right leg -> down to bottom-right.
// Segment lengths 200 + 100 + 120 + 100 + 200 = 720, so the stops sit at 0%, 27.8%, 50%, 72.2% and 100% of the route.
const ROUTE = 'M90 250 V50 V150 H210 V50 V250';
const SHAPE = 'M90 50 V250 M210 50 V250 M90 150 H210';
const STOPS = [
  { at: 0, x: 90, y: 250, lx: 48, ly: 255, anchor: 'end' as const },
  { at: 27.8, x: 90, y: 50, lx: 48, ly: 55, anchor: 'end' as const },
  { at: 50, x: 150, y: 150, lx: 150, ly: 12, anchor: 'middle' as const }, // above the H, with a pointer down to the bar
  { at: 72.2, x: 210, y: 50, lx: 252, ly: 55, anchor: 'start' as const },
  { at: 100, x: 210, y: 250, lx: 252, ly: 255, anchor: 'start' as const },
];

export function HTrack({ step }: { step: number }) {
  const s = STOPS[step];
  return (
    <svg viewBox="-55 -12 410 312" className="w-full max-w-[420px] h-auto" role="img" aria-label={`Step ${step + 1} of ${INTRO_STEPS.length}: ${INTRO_STEPS[step].stop}`}>
      <ellipse cx="150" cy="285" rx="110" ry="10" fill="#0f172a" opacity="0.06" />
      <path d="M150 20 V112" stroke="#c4cad3" strokeWidth="1.5" strokeDasharray="3 4" />
      {/* depth, body, inner lane */}
      <path d={SHAPE} transform="translate(0 9)" stroke="#147a59" strokeWidth="66" strokeLinecap="round" fill="none" />
      <path d={SHAPE} stroke="#1D9E75" strokeWidth="66" strokeLinecap="round" fill="none" />
      <path d={SHAPE} stroke="#2fb487" strokeWidth="40" strokeLinecap="round" fill="none" />
      {/* the dotted road, then the travelled part */}
      <path d={SHAPE} stroke="#ffffff" strokeOpacity="0.75" strokeWidth="3" strokeLinecap="round" strokeDasharray="0 9" fill="none" />
      <path d={ROUTE} pathLength={100} stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none"
        strokeDasharray={`${s.at} 100`} style={{ transition: 'stroke-dasharray 650ms ease-in-out' }} />
      {STOPS.map((p, i) => (
        <g key={i}>
          {i === step ? (
            <g>
              <circle cx={p.x} cy={p.y} r="11" fill="#ffffff" />
              <circle cx={p.x} cy={p.y} r="5" fill="#1D9E75" />
            </g>
          ) : (
            <circle cx={p.x} cy={p.y} r="4.5" fill="#ffffff" opacity={i < step ? 1 : 0.65} />
          )}
          <text x={p.lx} y={p.ly} textAnchor={p.anchor} fontSize="15" fontFamily="DM Sans, system-ui, sans-serif"
            fontWeight={i === step ? 700 : 500} fill={i === step ? '#16254a' : '#8b93a1'}>{INTRO_STEPS[i].stop}</text>
        </g>
      ))}
    </svg>
  );
}

/* ── The tour (presentational, so it is easy to test) ───── */
export function InterviewIntroTour({ finishLabel, onFinish, onSkip, onSignOut }: { finishLabel: string; onFinish: () => void; onSkip: () => void; onSignOut?: () => void }) {
  const [step, setStep] = useState(0);
  const last = step === INTRO_STEPS.length - 1;
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } heading.current?.focus(); }, [step]);
  const cur = INTRO_STEPS[step];

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="flex items-center justify-between px-5 sm:px-10 pt-5">
        <img src="/logo.png" alt="Humiq Loop" className="h-9 w-auto" />
        <div className="flex items-center gap-5 text-sm">
          {!last && <button type="button" onClick={onSkip} className="text-gray-500 hover:text-navy cursor-pointer">Skip</button>}
          {onSignOut && <button type="button" onClick={onSignOut} className="text-gray-500 hover:text-navy cursor-pointer">Sign out</button>}
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-8 flex flex-col">
        <div className="h-10">
          {step > 0 && (
            <button type="button" onClick={() => setStep((s) => s - 1)} aria-label="Previous step"
              className="w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center cursor-pointer">
              <ArrowLeft size={18} />
            </button>
          )}
        </div>
        <div aria-live="polite" className="mt-4 min-h-[9rem] sm:min-h-[8rem]">
          <h1 ref={heading} tabIndex={-1} className="font-display text-3xl sm:text-[2.6rem] leading-tight font-bold text-navy outline-none">{cur.title}</h1>
          <p className="mt-3 text-base sm:text-lg text-gray-500 max-w-2xl">{cur.body}</p>
        </div>

        <div className="flex-1 flex items-center justify-center py-6"><HTrack step={step} /></div>

        <div className="flex items-center justify-center gap-1.5 mb-5" aria-hidden>
          {INTRO_STEPS.map((_, i) => <span key={i} className={cn('h-1.5 rounded-full transition-all', i === step ? 'w-6 bg-green' : i < step ? 'w-1.5 bg-green/50' : 'w-1.5 bg-gray-200')} />)}
        </div>
        <button type="button" autoFocus onClick={() => (last ? onFinish() : setStep((s) => s + 1))}
          className="w-full rounded-full bg-[#1d1d1b] hover:bg-black text-white text-lg font-semibold py-4 transition-colors cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-green/40">
          {last ? finishLabel : step === 0 ? 'Tell me more' : 'Continue'}
        </button>
      </main>
    </div>
  );
}

/* ── Route wrapper ───────────────────────────────────────── */
export function InterviewIntroPage() {
  const router = useRouter();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { next } = useSearch({ strict: false }) as { next?: string };
  const target = safeNextPath(next);
  const startsInterview = /[?&]start=/.test(target) || /\/open-interviews\//.test(target);

  const done = () => { markInterviewIntroSeen(user?.id); router.history.push(target); };
  return (
    <InterviewIntroTour
      finishLabel={startsInterview ? 'Start my interview' : 'Got it'}
      onFinish={done}
      onSkip={done}
      onSignOut={async () => { await logout(); void navigate({ to: '/login' }); }}
    />
  );
}
