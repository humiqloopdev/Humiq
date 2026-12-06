// Candidate Assessment Funnel: a looping illustration of many candidates entering, the AI interview screening them,
// and one strong, scored candidate coming out. The animation lives in index.css (.funnel-*) and stops for
// visitors who prefer reduced motion, who see the finished picture instead.
import { Sparkles, ThumbsUp } from 'lucide-react';

const GREEN = '#1D9E75';
const FRAME = '#CFCFCF';
const FUNNEL = '#7B7B7B';

interface Person { skin: string; hair: string; shirt: string; style: 'short' | 'long' | 'bob' | 'curly'; glasses?: boolean; beard?: boolean }

export const PEOPLE: Person[] = [
  { skin: '#B9784F', hair: '#2E1F1A', shirt: '#FFB3C0', style: 'short', beard: true },
  { skin: '#EBB98A', hair: '#4A2F27', shirt: '#33475B', style: 'long' },
  { skin: '#EBB98A', hair: '#4A2F27', shirt: '#E4E4E4', style: 'bob', glasses: true },
  { skin: '#EBB98A', hair: '#7A3F2B', shirt: '#BDF7EE', style: 'curly', glasses: true, beard: true },
];

/** A friendly avatar inside a rounded frame, drawn around (0, 0) at 56 x 56. */
export function Avatar({ p }: { p: Person }) {
  return (
    <g>
      <rect x={-30} y={-30} width={60} height={60} rx={7} fill="#fff" stroke={FRAME} strokeWidth={4} />
      <clipPath id={`clip-${p.shirt.slice(1)}-${p.style}`}><rect x={-27} y={-27} width={54} height={54} rx={5} /></clipPath>
      <g clipPath={`url(#clip-${p.shirt.slice(1)}-${p.style})`}>
        {p.style === 'long' && <rect x={-15} y={-22} width={30} height={46} rx={13} fill={p.hair} />}
        <path d={`M-26 30 C-26 12 -14 8 0 8 C14 8 26 12 26 30 Z`} fill={p.shirt} />
        <rect x={-5} y={2} width={10} height={9} fill={p.skin} />
        <ellipse cx={0} cy={-5} rx={12} ry={14} fill={p.skin} />
        {p.beard && <path d="M-11 -2 C-11 12 11 12 11 -2 C7 4 -7 4 -11 -2 Z" fill={p.hair} />}
        {p.style === 'short' && <path d="M-13 -9 C-13 -24 13 -24 13 -9 C8 -14 -8 -14 -13 -9 Z" fill={p.hair} />}
        {p.style === 'bob' && <path d="M-15 8 L-15 -9 C-15 -26 15 -26 15 -9 L15 8 L11 8 L11 -9 C6 -14 -6 -14 -11 -9 L-11 8 Z" fill={p.hair} />}
        {p.style === 'long' && <path d="M-13 -8 C-13 -22 13 -22 13 -8 C8 -14 -8 -14 -13 -8 Z" fill={p.hair} />}
        {p.style === 'curly' && (
          <g fill={p.hair}>
            {[-12, -6, 0, 6, 12].map((x) => <circle key={x} cx={x} cy={-17 + Math.abs(x) / 4} r={6} />)}
          </g>
        )}
        <circle cx={-4.5} cy={-4} r={1.4} fill="#2B2B2B" />
        <circle cx={4.5} cy={-4} r={1.4} fill="#2B2B2B" />
        <path d="M-3.5 3 Q0 6 3.5 3" fill="none" stroke="#7A3B2E" strokeWidth={1.4} strokeLinecap="round" />
        {p.glasses && (
          <g fill="none" stroke="#3A3A3A" strokeWidth={1.6}>
            <rect x={-10} y={-8} width={8.5} height={7} rx={2.5} /><rect x={1.5} y={-8} width={8.5} height={7} rx={2.5} /><path d="M-1.5 -5 H1.5" />
          </g>
        )}
      </g>
    </g>
  );
}

// Where each candidate starts on the top rim (the neck of the funnel is at x = 380).
const START_X = [180, 300, 460, 580];
const WINNER = 2;

export function AssessmentFunnel() {
  return (
    <section className="relative overflow-hidden bg-white px-5 py-20 sm:px-8" aria-labelledby="funnel-heading">
      <div className="mx-auto max-w-5xl">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-wider text-green">Candidate Assessment Funnel</p>
          <h2 id="funnel-heading" className="mt-2 font-display text-3xl font-extrabold text-navy sm:text-4xl">Interview everyone. Shortlist the best.</h2>
          <p className="mt-3 text-gray-500">Every candidate gets the same fair, structured AI interview. You see a scored, ranked shortlist instead of a pile of CVs.</p>
        </div>

        <div className="mx-auto mt-2 max-w-[760px]">
          <svg
            viewBox="0 58 760 592"
            className="h-auto w-full"
            role="img"
            aria-label="Candidates enter the top of a funnel. The Humiq Loop AI interview screens them, and one candidate comes out the bottom with a score of 82 out of 100."
          >
            {/* Funnel body */}
            <ellipse cx={380} cy={112} rx={262} ry={34} fill="none" stroke={FUNNEL} strokeWidth={5} />
            <path d="M120 118 C200 200 300 262 312 330 M640 118 C560 200 460 262 448 330" fill="none" stroke={FUNNEL} strokeWidth={5} strokeLinecap="round" />
            <path d="M312 330 C318 400 304 470 296 640 M448 330 C442 400 456 470 464 640" fill="none" stroke={FUNNEL} strokeWidth={5} strokeLinecap="round" />
            <ellipse cx={380} cy={330} rx={68} ry={15} fill="#fff" stroke={FUNNEL} strokeWidth={5} />

            {/* Brand label inside the funnel: the same logo file the site header uses */}
            <g transform="translate(380 222)" textAnchor="middle">
              <image href="/logo.png" x={-110} y={-34} width={220} height={39.2} preserveAspectRatio="xMidYMid meet" aria-label="Humiq Loop" />
              <text x={0} y={38} fontSize={20} fontWeight={800} fill="#111" fontFamily="'DM Sans', sans-serif">AI interviews</text>
            </g>

            {/* Candidates: each starts on the rim and falls toward the neck. Only one makes it through. */}
            {PEOPLE.map((p, i) => {
              const winner = i === WINNER;
              return (
                <g key={i} transform={`translate(${START_X[i]} ${i % 2 ? 100 : 118})`}>
                  <g className={winner ? 'funnel-person funnel-winner' : 'funnel-person funnel-loser'}
                    style={{ ['--dx' as string]: `${380 - START_X[i]}px`, ['--delay' as string]: `${i * 0.25}s` }} data-testid={winner ? 'funnel-winner' : 'funnel-loser'}>
                    <Avatar p={p} />
                  </g>
                </g>
              );
            })}

            {/* Result: thumbs-up badge and score for the candidate who came through */}
            <g transform="translate(380 570)">
              <g className="funnel-result">
                <circle cx={36} cy={-36} r={20} fill={GREEN} />
                <foreignObject x={24} y={-48} width={24} height={24}><div className="flex h-6 w-6 items-center justify-center text-white"><ThumbsUp size={15} fill="currentColor" /></div></foreignObject>
                <text x={0} y={58} textAnchor="middle" fontSize={22} fontWeight={700} fill="#111" fontFamily="'DM Sans', sans-serif" data-testid="funnel-score">82 / 100</text>
              </g>
            </g>
          </svg>
        </div>

        <ol className="mx-auto mt-4 grid max-w-3xl gap-4 text-center sm:grid-cols-3">
          {[
            ['Invite everyone', 'Send a personal link by email, or share one link with all applicants.'],
            ['AI interviews each one', 'Voice, chat or code, with follow-ups that dig into real depth.'],
            ['Review a ranked shortlist', 'Scores, summaries and transcripts, ready as soon as each interview ends.'],
          ].map(([t, d], i) => (
            <li key={t} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card">
              <span className="mx-auto mb-2 flex h-7 w-7 items-center justify-center rounded-full bg-green text-sm font-bold text-white">{i + 1}</span>
              <div className="flex items-center justify-center gap-1.5 font-bold text-navy">{i === 1 && <Sparkles size={14} className="text-green" />}{t}</div>
              <p className="mt-1 text-sm text-gray-500">{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
