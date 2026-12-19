// src/components/ui/recruitment/scorecard-view.tsx
import { ReactNode } from 'react';
import { CheckCircle2, Download, Lightbulb, TrendingDown } from 'lucide-react';
import { Card, ProgressBar, ScoreRing } from '@/components/ui/common';
import type { InterviewInfo, Recommendation, Scorecard } from '@/api/recruitment/recruitmentApi';
import { ScoreRadar } from './charts';
import { AiDisclaimer, fmtDateTime, fmtDuration, INTERVIEW_LABEL, RecommendationBadge, scoreColor } from './recruitment-parts';

/** Opens the browser print dialog ("Save as PDF") with the app navigation hidden, using the report print mode in index.css. */
function printPage() {
  document.body.classList.add('printing-report');
  window.addEventListener('afterprint', () => document.body.classList.remove('printing-report'), { once: true });
  window.print();
}

const DIMENSIONS = [
  ['technical', 'Technical Skills'],
  ['communication', 'Communication'],
  ['problemSolving', 'Problem-Solving'],
  ['analytical', 'Analytical Thinking'],
  ['domain', 'Domain Knowledge'],
] as const;

function Bullets({ icon, title, items, tone }: { icon: ReactNode; title: string; items: string[]; tone: string }) {
  return (
    <Card>
      <h3 className={`font-display font-bold mb-3 flex items-center gap-2 ${tone}`}>{icon}{title}</h3>
      {items.length ? (
        <ul className="space-y-2 text-sm text-gray-600 list-disc pl-5">{items.map((s, i) => <li key={i}>{s}</li>)}</ul>
      ) : (
        <p className="text-sm text-gray-400">Nothing recorded.</p>
      )}
    </Card>
  );
}

export function ScorecardView({ scorecard, candidate, jobTitle, interview, showRecommendation = true, actions }: {
  scorecard: Omit<Scorecard, 'recommendation'> & { recommendation?: Recommendation | null };
  candidate: { name: string; email: string };
  jobTitle: string;
  interview: Omit<InterviewInfo, 'sessionId'>;
  /** Candidates see their scores and feedback but not the employer-facing hiring recommendation. */
  showRecommendation?: boolean;
  actions?: ReactNode;
}) {
  const s = scorecard.scores;
  return (
    <div className="space-y-5 scorecard-print">
      <AiDisclaimer />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-display font-bold text-navy truncate">{candidate.name}</h2>
            <p className="text-sm text-gray-500">{candidate.email}</p>
            <p className="text-sm text-gray-500 mt-1">Applied for <strong className="text-gray-700">{jobTitle}</strong></p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 print:hidden">{actions}
            <button type="button" onClick={printPage} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-600 hover:border-green hover:text-green cursor-pointer"><Download size={15} /> Download PDF</button>
          </div>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-5 border-t border-gray-100 text-sm">
          <div><dt className="text-xs text-gray-400">Interview date</dt><dd className="font-semibold text-gray-700">{fmtDateTime(interview.completedAt ?? interview.startedAt)}</dd></div>
          <div><dt className="text-xs text-gray-400">Duration</dt><dd className="font-semibold text-gray-700">{fmtDuration(interview.durationSeconds)}</dd></div>
          <div><dt className="text-xs text-gray-400">Interview status</dt><dd className="font-semibold text-gray-700">{INTERVIEW_LABEL[interview.state]}</dd></div>
          {showRecommendation && <div><dt className="text-xs text-gray-400">AI recommendation</dt><dd className="mt-0.5"><RecommendationBadge value={scorecard.recommendation} /></dd></div>}
        </dl>
      </Card>

      {scorecard.partial && (
        <div className="rounded-xl border border-amber/30 bg-amber-lt px-3 py-2.5 text-xs text-amber">Only the overall score was available for this interview; the detailed breakdown could not be generated.</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <Card className="lg:col-span-2 flex flex-col items-center justify-center text-center">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Overall AI score</div>
          {s.overall != null ? <ScoreRing score={s.overall} sz="lg" /> : <div className="text-4xl font-bold text-gray-300">—</div>}
          <div className={`mt-2 text-sm font-semibold ${scoreColor(s.overall)}`}>{s.overall != null ? `${s.overall} / 100` : 'Not scored'}</div>
          <div className="w-full mt-2"><ScoreRadar scores={s} /></div>
        </Card>
        <Card className="lg:col-span-3">
          <h3 className="font-display font-bold text-navy mb-4">Score breakdown</h3>
          <div className="space-y-4">
            {DIMENSIONS.map(([key, label]) => (
              s[key] != null
                ? <ProgressBar key={key} label={label} value={s[key]!} showVal />
                : <div key={key} className="flex justify-between text-xs"><span className="font-semibold text-gray-600">{label}</span><span className="text-gray-400">Not assessed</span></div>
            ))}
          </div>
        </Card>
      </div>

      {scorecard.summary && (
        <Card>
          <h3 className="font-display font-bold text-navy mb-2">AI evaluation summary</h3>
          <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{scorecard.summary}</p>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Bullets icon={<CheckCircle2 size={16} />} title="Strengths" items={scorecard.strengths} tone="text-green" />
        <Bullets icon={<TrendingDown size={16} />} title="Weaknesses" items={scorecard.weaknesses} tone="text-red" />
        <Bullets icon={<Lightbulb size={16} />} title="Areas of improvement" items={scorecard.improvements} tone="text-amber" />
      </div>
    </div>
  );
}
