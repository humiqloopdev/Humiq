// src/components/ui/landing/how-it-works-page.tsx
import { PageHero, PublicPage, Section, CtaBand } from './public-page';

const EMPLOYER_STEPS: [string, string][] = [
  ['Create your employer account', 'Set up your organization profile and open your recruitment workspace.'],
  ['Publish a job', 'Add the title, description, responsibilities, qualifications and the skills you need.'],
  ['Candidates apply', 'Published jobs reach candidates on the job board. Applications arrive in one place.'],
  ['Candidates take the AI interview', 'Each candidate answers role-related questions by chat or voice. Each interview can be taken once.'],
  ['Review scorecards', 'Open each candidate’s scorecard, transcript and recommendation, with the job’s impressions and completion rates on your dashboard.'],
  ['Make the hiring decision', 'Use the results and your team’s judgment to choose the next step. A person always makes the call.'],
];

const CANDIDATE_STEPS: [string, string][] = [
  ['Explore jobs', 'Search and filter open roles by skill, location, work mode and experience. No account is needed to browse.'],
  ['Understand the role', 'Read the description, responsibilities, qualifications and required skills before you apply.'],
  ['Apply', 'Send your application with your resume and skills. Your application enters the employer’s workflow.'],
  ['Take your AI interview', 'Start from My Applications. A short tour explains the process the first time.'],
  ['Get your scorecard', 'After the interview, your AI scorecard shows your skill scores, strengths and what to improve.'],
  ['Follow your progress', 'Track each application’s status and get notified when it changes.'],
];

function StepList({ steps }: { steps: [string, string][] }) {
  return (
    <ol className="grid gap-5 md:grid-cols-2">
      {steps.map(([t, d], i) => (
        <li key={t} className="flex gap-4 rounded-2xl bg-white p-6 shadow-card border border-gray-100">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy text-white font-display font-bold">{i + 1}</span>
          <div>
            <h3 className="font-display font-bold text-navy">{t}</h3>
            <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">{d}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HowItWorksPage() {
  return (
    <PublicPage>
      <PageHero
        eyebrow="How it works"
        title="From opportunity to evaluation, every step connected"
        body="Humiq Loop links job publishing, applications, AI interviews and scorecards, so nothing lives in a separate tool."
      >
        <a href="#employers" className="rounded-full border border-gray-200 px-5 py-2.5 text-sm font-semibold text-navy hover:border-green hover:text-green">For employers</a>
        <a href="#candidates" className="rounded-full border border-gray-200 px-5 py-2.5 text-sm font-semibold text-navy hover:border-green hover:text-green">For candidates</a>
        <a href="#interview" className="rounded-full border border-gray-200 px-5 py-2.5 text-sm font-semibold text-navy hover:border-green hover:text-green">The AI interview</a>
      </PageHero>

      <Section id="employers" tone="gray" title="For employers" body="Create a job, let candidates apply and interview, then review scored results before you decide.">
        <StepList steps={EMPLOYER_STEPS} />
      </Section>

      <Section id="candidates" title="For candidates" body="Find a role you care about, apply, and show what you can do in a structured interview.">
        <StepList steps={CANDIDATE_STEPS} />
      </Section>

      <Section id="interview" tone="gray" title="The AI interview and assessment" body="Questions are written for the role. Answers are scored against clear criteria, and people make the decision.">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            ['Role-relevant questions', 'Questions and criteria follow the job’s requirements, so every candidate for a role is assessed the same way.'],
            ['Scorecards with reasons', 'Scores cover technical skills, communication, problem-solving, analytical thinking and domain knowledge, with strengths and areas to improve.'],
            ['Integrity controls', 'Where enabled, tab-switch and paste monitoring is recorded. These signals are reviewed in context and are not proof of misconduct.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-2xl bg-white p-6 shadow-card border border-gray-100">
              <h3 className="font-display font-bold text-navy">{t}</h3>
              <p className="mt-1.5 text-sm text-gray-500 leading-relaxed">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      <CtaBand
        title="Discover how Humiq Loop works for you"
        body="Start hiring with AI, or find your next role and take the interview."
        primary={{ label: 'Explore jobs', to: '/jobs' }}
        secondary={{ label: 'Start hiring', to: '/employers' }}
      />
    </PublicPage>
  );
}
