// src/components/ui/auth/landing-page.tsx
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowRight, BarChart3, Check, FileText, Mail, Mic, ShieldCheck, Sparkles, Target,
} from 'lucide-react';
import { Btn } from '@/components/ui/common';
import { PublicNav } from '@/components/ui/layout';
import { HeroBackground } from '@/components/ui/landing/hero-background';
import { IntroPlayer } from '@/components/ui/landing/intro-player';
import { FlowShowcase } from '@/components/ui/landing/flow-showcase';
import { AssessmentFunnel } from '@/components/ui/landing/assessment-funnel';
import { PublicFooter } from '@/components/ui/landing/public-footer';

const FEATURES = [
  { icon: <Sparkles size={22} />, title: 'AI-drafted interviews', desc: 'Turn a job description into questions and scoring criteria in minutes.' },
  { icon: <Mic size={22} />, title: 'Voice, chat and code', desc: 'Candidates talk, type or write code, whichever suits the question.' },
  { icon: <Target size={22} />, title: 'Skill matching', desc: 'Published interviews reach candidates whose skills fit the role.' },
  { icon: <Mail size={22} />, title: 'Invite by email or link', desc: 'Send a personal link by email and track every candidate.' },
  { icon: <ShieldCheck size={22} />, title: 'Fair and monitored', desc: 'One attempt per email, plus tab-switch and paste monitoring.' },
  { icon: <FileText size={22} />, title: 'Live transcript', desc: 'Every word is captured as the conversation happens.' },
  { icon: <BarChart3 size={22} />, title: 'Scored reports', desc: 'A summary, per-question scores and strengths, ready after each interview.' },
  { icon: <Check size={22} />, title: 'Simple hiring flow', desc: 'From a job description to a ranked shortlist in one workspace.' },
];

/** Pro is billed monthly or yearly (toggle). Enterprise is quoted, so it has no price. */
const PRO_PRICES = {
  monthly: { amount: '$29.99', per: '/ month', billed: 'Billed monthly' },
  yearly: { amount: '$299', per: '/ year', billed: 'Billed yearly' },
} as const;
const PRO_FEATS = ['10 active roles', 'Full candidate pool', 'Advanced analytics', 'API access'];
const ENTERPRISE_FEATS = ['Unlimited roles', 'Dedicated support', 'SSO + custom config', 'Contract pricing'];

const FAQ = [
  { q: 'Can it interview for non-technical roles?', a: 'Yes. Questions can be behavioural, situational or role-specific, and the AI interviewer adapts its follow-ups to the answers it hears.' },
  { q: 'What does a candidate need?', a: 'A recent version of Chrome. For voice interviews they also need a microphone; text chat works without one.' },
  { q: 'Can someone take the same interview twice?', a: 'No. Each email address can take a given interview once, and the same email can still take other interviews.' },
  { q: 'When do I get the report?', a: 'Right after the interview ends, with a summary, scores for each question and criterion, and the full transcript.' },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const hireWithAi = () => navigate({ to: '/signup', search: { role: 'employer' } });
  const takeInterview = () => navigate({ to: '/signup', search: { role: 'candidate' } });

  return (
    <div className="min-h-screen bg-white">
      <PublicNav />
      <div className="pt-16">
        {/* Hero: headline, then the intro player */}
        <section className="relative overflow-hidden bg-white text-navy px-5 sm:px-8 py-6 min-h-[calc(100vh-4rem)] flex items-center">
          <HeroBackground />
          <div className="relative w-full max-w-5xl mx-auto text-center">
            <p className="inline-flex items-center gap-2 text-green-dk text-sm font-semibold px-4 py-1.5 bg-green-lt/60 border border-green/25 rounded-full">
              <Sparkles size={14} /> AI interviews for every role
            </p>
            <h1 className="mt-[2.5vh] font-display font-extrabold leading-[1.08] text-[clamp(1.75rem,min(7vw,8.5vh),3.75rem)]">
              Let an AI interviewer<br /><span className="text-green">meet every candidate.</span>
            </h1>
            <div className="mt-[3vh]"><IntroPlayer /></div>
            <div className="mt-[3vh] flex gap-3 sm:gap-4 justify-center flex-wrap">
              <Btn v="primary" sz="xl" onClick={hireWithAi}>Start hiring with AI <ArrowRight size={18} /></Btn>
              <Btn v="outline" sz="xl" className="!border-navy !text-navy !bg-white hover:!bg-navy hover:!text-white" onClick={takeInterview}>Take an interview</Btn>
            </div>
          </div>
        </section>

        <AssessmentFunnel />

        <FlowShowcase />

        {/* Reports */}
        <section className="py-20 px-5 sm:px-8 bg-navy text-white">
          <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-10 items-center">
            <div>
              <p className="text-green font-bold text-sm uppercase tracking-wider">Reports</p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold leading-tight">A scored report the moment the interview ends</h2>
              <p className="mt-4 text-white/70 leading-relaxed">No more notes to write up. Each interview is summarised and scored against the criteria you chose, so you can compare people on the same footing.</p>
              <ul className="mt-6 space-y-3">
                {['Overall score and a plain-language summary', 'A score and written evaluation for every question', 'Strengths and areas to improve, per answer', 'Full transcript, submitted code and monitoring log'].map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-white/85"><Check size={18} className="mt-0.5 shrink-0 text-green" /> {p}</li>
                ))}
              </ul>
            </div>
            <figure className="rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-white">
              <img src="/landing/emp-7-report.jpg" alt="A session report with an overall score, summary and question-by-question evaluation" width={1440} height={900} loading="lazy" decoding="async" className="block w-full h-auto" />
            </figure>
          </div>
        </section>

        {/* Features */}
        <section className="py-20 px-5 sm:px-8 bg-gray-50">
          <div className="max-w-6xl mx-auto">
            <h2 className="text-center font-display text-3xl sm:text-4xl font-extrabold text-navy">Everything in one workspace</h2>
            <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {FEATURES.map((f) => (
                <div key={f.title} className="rounded-2xl bg-white p-6 shadow-card border border-gray-100">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-xlt text-green-dk">{f.icon}</span>
                  <h3 className="mt-4 font-display font-bold text-navy text-lg">{f.title}</h3>
                  <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-20 py-20 px-5 sm:px-8 bg-white">
          <div className="max-w-5xl mx-auto">
            <div className="text-center max-w-2xl mx-auto">
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-navy">Simple plans for employers</h2>
              <p className="mt-3 text-gray-500">Candidates always use Humiq Loop for free. Employers start with a 14-day free trial.</p>
            </div>
            <div className="mt-10 grid md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              {/* Pro: Monthly / Yearly toggle, large price, checklist */}
              <div className="rounded-3xl p-7 border border-green shadow-xl ring-2 ring-green/20 bg-gradient-to-b from-green-xlt/60 to-white">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-xl font-extrabold text-navy">Humiq Pro</h3>
                  <span className="rounded-full bg-green text-white text-xs font-bold px-3 py-1">Most popular</span>
                </div>
                <div role="group" aria-label="Billing period" className="mt-5 inline-flex rounded-full bg-gray-100 p-1">
                  {(['monthly', 'yearly'] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={cycle === k} onClick={() => setCycle(k)}
                      className={`rounded-full px-5 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${cycle === k ? 'bg-white text-navy shadow-card' : 'text-gray-500 hover:text-navy'}`}>
                      {k === 'monthly' ? 'Monthly' : 'Yearly'}
                    </button>
                  ))}
                </div>
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="font-display text-5xl font-extrabold text-navy">{PRO_PRICES[cycle].amount}</span>
                  <span className="text-lg text-gray-500">{PRO_PRICES[cycle].per}</span>
                </div>
                <p className="text-sm text-gray-400 mt-1">{PRO_PRICES[cycle].billed}</p>
                <p className="mt-5 text-gray-600">Run AI interviews for every open role, with a full candidate pool and reports.</p>
                <ul className="mt-6 space-y-3 border-t border-gray-100 pt-6">
                  {PRO_FEATS.map((f) => <li key={f} className="flex items-center gap-2.5 text-gray-700"><Check size={18} className="text-green shrink-0" /> {f}</li>)}
                </ul>
                <div className="mt-8"><Btn v="primary" block onClick={hireWithAi}>Start free trial</Btn></div>
              </div>

              {/* Enterprise: quoted, unchanged content */}
              <div className="rounded-3xl p-7 border border-gray-100 shadow-card bg-white">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-xl font-extrabold text-navy">Enterprise</h3>
                </div>
                {/* Same height as the Pro billing toggle, so both prices sit on one line */}
                <div className="mt-5 h-[38px]" aria-hidden />
                <div className="mt-6 flex items-baseline gap-2">
                  <span className="font-display text-5xl font-extrabold text-navy">Custom</span>
                </div>
                <p className="text-sm text-gray-400 mt-1">Tailored to your organization</p>
                <p className="mt-5 text-gray-600">For larger teams that need scale, security and contract terms.</p>
                <ul className="mt-6 space-y-3 border-t border-gray-100 pt-6">
                  {ENTERPRISE_FEATS.map((f) => <li key={f} className="flex items-center gap-2.5 text-gray-700"><Check size={18} className="text-green shrink-0" /> {f}</li>)}
                </ul>
                <div className="mt-8"><Btn v="outline" block onClick={() => navigate({ to: '/contact' })}>Contact us</Btn></div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="py-20 px-5 sm:px-8 bg-gray-50">
          <div className="max-w-3xl mx-auto">
            <h2 className="text-center font-display text-3xl sm:text-4xl font-extrabold text-navy">Questions, answered</h2>
            <div className="mt-8 space-y-3">
              {FAQ.map((f) => (
                <details key={f.q} className="group rounded-2xl bg-white border border-gray-100 shadow-card px-6 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-navy">
                    {f.q}<span className="text-green text-xl leading-none transition-transform group-open:rotate-45" aria-hidden>+</span>
                  </summary>
                  <p className="mt-3 text-gray-600 leading-relaxed">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Closing call to action */}
        <section className="px-5 sm:px-8 py-20 bg-gradient-to-br from-navy to-green-dk text-white text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold">Ready to meet your AI interviewer?</h2>
          <p className="mt-3 text-white/75 max-w-xl mx-auto">Set up your first interview in minutes, or find one that matches your skills.</p>
          <div className="mt-8 flex gap-3 justify-center flex-wrap">
            <Btn v="primary" sz="xl" onClick={hireWithAi}>Start hiring with AI <ArrowRight size={18} /></Btn>
            <Btn v="outline" sz="xl" className="!border-white/60 !text-white !bg-white/10 hover:!bg-white hover:!text-navy" onClick={takeInterview}>Take an interview</Btn>
          </div>
        </section>

        <PublicFooter />
      </div>
    </div>
  );
}
