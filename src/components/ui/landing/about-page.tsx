// src/components/ui/landing/about-page.tsx
import { Check } from 'lucide-react';
import { CtaBand, PageHero, PublicPage, Section } from './public-page';

const PROBLEMS: [string, string][] = [
  ['Disconnected workflows', 'Job posts, applications, interviews and evaluation often sit in different tools, which adds complexity.'],
  ['Time-consuming screening', 'Reviewing applications and arranging interviews can take a large share of recruiter time.'],
  ['Limited view of ability', 'A resume shows experience, but rarely how someone approaches a problem or explains an idea.'],
  ['Inconsistent interviews', 'Unstructured interviews make it hard to compare candidates on the same footing.'],
];

const MISSION = [
  'Create and manage job opportunities more efficiently.',
  'Connect job requirements with candidate capabilities.',
  'Run structured AI-powered interviews.',
  'Understand candidate performance through assessment insights.',
  'Support more informed hiring decisions.',
];

const COMMITMENTS = [
  'Responsible AI: the platform supports decisions, it does not make them.',
  'Transparency: candidates know what the interview covers and how it works.',
  'Human judgment: people review results and make the final hiring decision.',
];

export function AboutPage() {
  return (
    <PublicPage>
      <PageHero
        eyebrow="About Humiq Loop"
        title="Rethinking how talent is discovered and evaluated"
        body="Great talent deserves more than a resume review, and great hiring deserves more than guesswork."
      />

      <Section title="Who we are" body="Humiq Loop is an AI-powered recruitment and interview assessment platform for hiring teams and job seekers.">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl bg-white p-7 shadow-card border border-gray-100">
            <h3 className="font-display text-lg font-bold text-navy">For employers</h3>
            <p className="mt-2 text-gray-500 leading-relaxed">Publish jobs, manage candidates, run AI-powered interviews and review assessment scorecards from one dashboard.</p>
          </div>
          <div className="rounded-2xl bg-white p-7 shadow-card border border-gray-100">
            <h3 className="font-display text-lg font-bold text-navy">For candidates</h3>
            <p className="mt-2 text-gray-500 leading-relaxed">Explore relevant jobs, apply, show what you can do in a structured interview and see your own scorecard.</p>
          </div>
        </div>
      </Section>

      <Section tone="gray" title="Our story" body="Hiring is one of the most important decisions an organization makes, yet recruitment often involves disconnected steps, manual coordination and inconsistent evaluation.">
        <p className="text-gray-600 leading-relaxed max-w-3xl">Humiq Loop was built on a simple idea: bring job opportunities, interviews and candidate evaluation into one structured digital experience. Organizations should understand candidates better, and candidates should have a real chance to demonstrate what they can do. That belief drives how we build the platform.</p>
      </Section>

      <Section title="Our mission" body="Simplify and improve the hiring journey with intelligent technology, structured interviews and useful candidate insights.">
        <ul className="grid gap-3 sm:grid-cols-2">
          {MISSION.map((m) => (
            <li key={m} className="flex items-start gap-2.5 text-gray-700"><Check size={18} className="mt-0.5 shrink-0 text-green" /> {m}</li>
          ))}
        </ul>
        <p className="mt-8 text-navy font-semibold">Our vision: a smarter, more connected hiring ecosystem where skills, capabilities and potential shape every hiring decision.</p>
      </Section>

      <Section tone="gray" title="The problems we are solving">
        <div className="grid gap-5 sm:grid-cols-2">
          {PROBLEMS.map(([t, d]) => (
            <div key={t} className="rounded-2xl bg-white p-6 shadow-card border border-gray-100">
              <h3 className="font-display font-bold text-navy">{t}</h3>
              <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Our approach to AI-powered hiring" body="AI is a tool that supports better hiring decisions. Humiq Loop brings job management, AI interviews, assessment and scorecards into one structured workflow.">
        <ul className="grid gap-3 sm:grid-cols-2">
          {['Intelligent interview experiences', 'Structured candidate evaluation', 'Role-related assessment criteria', 'Centralized interview results', 'Meaningful recruitment insights', 'Human-led hiring decisions'].map((m) => (
            <li key={m} className="flex items-start gap-2.5 text-gray-700"><Check size={18} className="mt-0.5 shrink-0 text-green" /> {m}</li>
          ))}
        </ul>
      </Section>

      <Section tone="gray" title="Our commitment to companies and candidates" body="Technology can surface useful information, but people remain responsible for understanding context and making the final decision.">
        <ul className="space-y-3">
          {COMMITMENTS.map((c) => (
            <li key={c} className="rounded-xl bg-white border border-gray-100 px-5 py-4 text-gray-700">{c}</li>
          ))}
        </ul>
      </Section>

      <CtaBand
        title="Ready to experience a smarter way to hire?"
        body="Employers can start managing their recruitment journey. Candidates can explore opportunities and show what they can do."
        primary={{ label: 'Explore jobs', to: '/jobs' }}
        secondary={{ label: 'For employers', to: '/employers' }}
      />
    </PublicPage>
  );
}
