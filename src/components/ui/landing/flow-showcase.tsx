// src/components/ui/landing/flow-showcase.tsx
// Step-by-step walkthroughs of the employer and candidate journeys, each step shown with a real screen.
import { useEffect, useState } from 'react';
import { Activity, Building2, FileText, Info, LayoutDashboard, ListChecks, Mail, Mic, Search, Send, SlidersHorizontal, Sparkles, UserRound, Video } from 'lucide-react';
import { Roadmap, type RoadStop } from './roadmap';
import { cn } from '@/lib/utils';

export interface FlowStep extends RoadStop {}

export const EMPLOYER_STEPS: FlowStep[] = [
  { icon: LayoutDashboard, tags: ['Sessions', 'Results'], title: 'Start from your AI dashboard', body: 'See your interviews, running sessions and results in one place, and jump straight into a new interview.', image: '/landing/emp-1-dashboard.jpg', screen: 'Employer · AI Dashboard' },
  { icon: Sparkles, tags: ['AI drafted', 'Templates'], title: 'Create an interview in minutes', body: 'Paste a job description or pick a template and the AI drafts the questions and scoring criteria. Prefer full control? Build it by hand.', image: '/landing/emp-2-create.jpg', screen: 'Employer · New Interview' },
  { icon: ListChecks, tags: ['Live coding', 'Follow-ups'], title: 'Review and shape the questions', body: 'Reorder, edit or add questions, including live coding tasks. The interviewer asks them in order and probes with follow-ups.', image: '/landing/emp-3-questions.jpg', screen: 'Employer · Questions' },
  { icon: SlidersHorizontal, tags: ['Voice or chat', 'Anti-cheating'], title: 'Set skills, level and ground rules', body: 'List the skills you need, the experience level, the time limit, voice or chat, and anti-cheating monitoring. Skills decide which candidates see your interview.', image: '/landing/emp-4-settings.jpg', screen: 'Employer · Settings' },
  { icon: Send, tags: ['Email invite', 'Personal link'], title: 'Publish and invite', body: 'Publishing lists the interview for matching candidates automatically. Invite people by email or copy a personal link, and watch each person move from not started to completed.', image: '/landing/emp-5-invite.jpg', screen: 'Employer · Candidates' },
  { icon: Activity, tags: ['Live status', 'Scores'], title: 'Follow every session', body: 'A live list of sessions with status and scores, so you always know who has finished and who is in progress.', image: '/landing/emp-6-results.jpg', screen: 'Employer · Interview Results' },
  { icon: FileText, tags: ['Summary', 'Transcript'], title: 'Read the scored report', body: 'The moment an interview ends you get a summary, a score for every question and criterion, strengths, improvements and the full transcript.', image: '/landing/emp-7-report.jpg', screen: 'Employer · Session Report' },
];

export const CANDIDATE_STEPS: FlowStep[] = [
  { icon: Search, tags: ['Skill match'], title: 'Find interviews that match your skills', body: 'Open Interviews lists published interviews ranked by how well they fit your skills. New ones appear on their own.', image: '/landing/cand-1-matches.jpg', screen: 'Candidate · Open Interviews' },
  { icon: Info, tags: ['Skills', 'Duration'], title: 'Know exactly what to expect', body: 'See the required skills, experience level, duration, interview type and instructions before you decide to start.', image: '/landing/cand-2-details.jpg', screen: 'Candidate · Interview Details' },
  { icon: Mail, tags: ['One attempt per email'], title: 'Join with your email', body: 'Enter your email, read the short briefing and agree to the interview rules. Each email address can take an interview once.', image: '/landing/cand-3-briefing.jpg', screen: 'Candidate · Briefing' },
  { icon: Video, tags: ['Camera', 'Microphone'], title: 'Run a quick device check', body: 'Check your camera, microphone and screen sharing in a minute. Anything you cannot share can be skipped.', image: '/landing/cand-4-checklist.jpg', screen: 'Candidate · Checklist' },
  { icon: Mic, tags: ['Voice', 'Live transcript'], title: 'Talk to Humiq Loop AI', body: 'Have a natural voice conversation, follow the live transcript, and write code in the built-in editor when a question needs it.', image: '/landing/cand-5-voice.jpg', screen: 'Candidate · Interview Room' },
];

const JOURNEY = {
  employers: { start: 'You have a role to fill.', finish: 'You have a scored shortlist.', hint: (n: number) => `${n} steps, from your dashboard to a scored report.` },
  candidates: { start: 'You are looking for a role.', finish: 'You have finished your interview.', hint: (n: number) => `${n} steps, from finding an interview to talking with the AI.` },
} as const;

type Tab = 'employers' | 'candidates';

const tabFromHash = (): Tab | null => {
  if (typeof window === 'undefined') return null;
  const h = window.location.hash.replace('#', '');
  return h === 'employers' || h === 'candidates' ? h : null;
};

export function FlowShowcase() {
  const [tab, setTab] = useState<Tab>(() => tabFromHash() ?? 'employers');

  // Menu links like /#candidates switch the tab as well as scrolling to the section.
  useEffect(() => {
    const onHash = () => { const t = tabFromHash(); if (t) setTab(t); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const steps = tab === 'employers' ? EMPLOYER_STEPS : CANDIDATE_STEPS;
  const journey = JOURNEY[tab];

  return (
    <section id="how" className="scroll-mt-20 py-20 px-5 sm:px-8 bg-gray-50">
      <span id="employers" className="scroll-mt-24 block" />
      <span id="candidates" className="scroll-mt-24 block" />
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-navy">See exactly how it works</h2>
          <p className="mt-3 text-gray-500">Follow the road from the first click to the finish. Each step shows what you do and the real screen you will use.</p>
        </div>

        <div role="tablist" aria-label="Choose a journey" className="mt-8 flex justify-center">
          <div className="inline-flex rounded-full bg-white p-1.5 shadow-card border border-gray-100">
            {([['employers', 'For Employers', Building2], ['candidates', 'For Candidates', UserRound]] as const).map(([key, label, Icon]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                className={cn('flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-colors cursor-pointer', tab === key ? 'bg-navy text-white shadow' : 'text-gray-500 hover:text-navy')}>
                <Icon size={16} /> {label}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-4 text-center text-sm text-gray-500">{journey.hint(steps.length)}</p>
        <p className="mt-1 text-center text-xs text-gray-400">Move your cursor down the road and the icon follows. On a touch screen, scroll.</p>

        <div role="tabpanel">
          <Roadmap stops={steps} start={journey.start} finish={journey.finish} />
        </div>
        <p className="mt-10 text-center text-xs text-gray-400">Screens show sample data: a fictional company, role and candidates.</p>
      </div>
    </section>
  );
}
