// src/components/ui/landing/candidates-page.tsx
import { useNavigate } from '@tanstack/react-router';
import { Btn } from '@/components/ui/common';
import { CtaBand, PageHero, PublicPage, Section } from './public-page';

const PERKS: [string, string][] = [
  ['Discover jobs', 'Browse open roles with filters for work mode, experience, location and skills.'],
  ['Apply once, clearly', 'Send one application per job with your resume and skills. You see its status afterwards.'],
  ['Interview with AI', 'Answer questions for the role by chat or voice, and finish at your own pace in one sitting.'],
  ['Get your scorecard', 'See your scores, strengths and what to improve, once the interview is complete.'],
];

export function CandidatesPage() {
  const navigate = useNavigate();
  return (
    <PublicPage>
      <PageHero
        eyebrow="For candidates"
        title="Your skills deserve to be seen"
        body="Explore jobs, apply in minutes, and show what you can do in a structured AI interview, not just on paper."
      >
        <Btn sz="xl" onClick={() => navigate({ to: '/jobs' })}>Explore jobs</Btn>
        <Btn sz="xl" v="outline" onClick={() => navigate({ to: '/signup', search: { role: 'candidate' } })}>Create candidate account</Btn>
      </PageHero>

      <Section tone="gray" title="What you get" body="One account for everything from the first search to your scorecard.">
        <div className="grid gap-5 sm:grid-cols-2">
          {PERKS.map(([t, d]) => (
            <div key={t} className="rounded-2xl bg-white p-6 shadow-card border border-gray-100">
              <h3 className="font-display font-bold text-navy">{t}</h3>
              <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Before your interview" body="Most interviews take about 20 minutes. Check these first so nothing interrupts you.">
        <ul className="grid gap-3 sm:grid-cols-2 text-gray-700">
          <li className="rounded-xl border border-gray-100 px-5 py-4">A recent version of Chrome</li>
          <li className="rounded-xl border border-gray-100 px-5 py-4">A microphone, for voice answers (chat works without one)</li>
          <li className="rounded-xl border border-gray-100 px-5 py-4">A quiet place and a stable connection</li>
          <li className="rounded-xl border border-gray-100 px-5 py-4">Each interview can be taken once, so read the role first</li>
        </ul>
      </Section>

      <CtaBand
        title="Your next opportunity starts here"
        body="Explore open roles, then take the AI interview for the ones you apply to."
        primary={{ label: 'Explore opportunities', to: '/jobs' }}
        secondary={{ label: 'Get started', to: '/signup' }}
      />
    </PublicPage>
  );
}
