import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn(), useRouter: () => ({ history: { push: vi.fn() } }), useSearch: () => ({}) }));
vi.mock('@/store/authStore', () => ({ useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { id: 'u-1' }, logout: vi.fn() }) }));

import { INTRO_STEPS, InterviewIntroTour } from './interview-intro-tour';
import { hasSeenInterviewIntro, introUrl, markInterviewIntroSeen, safeNextPath } from '@/lib/interview-intro';

describe('InterviewIntroTour', () => {
  it('walks through every stage of the H track and finishes with the given label', async () => {
    const onFinish = vi.fn();
    render(<InterviewIntroTour finishLabel="Start my interview" onFinish={onFinish} onSkip={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome to Humiq Loop');
    expect(screen.getByRole('img', { name: /^Step/ })).toHaveAccessibleName(/Step 1 of 5: Welcome/);
    await userEvent.click(screen.getByRole('button', { name: 'Tell me more' }));
    for (let i = 1; i < INTRO_STEPS.length; i++) {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(INTRO_STEPS[i].title);
      expect(screen.getByRole('img', { name: /^Step/ })).toHaveAccessibleName(new RegExp(`Step ${i + 1} of 5: ${INTRO_STEPS[i].stop}`));
      if (i < INTRO_STEPS.length - 1) await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    }
    expect(onFinish).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Start my interview' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('can go back a step, and can be skipped (but not on the last step, where the main button is the way on)', async () => {
    const onSkip = vi.fn();
    render(<InterviewIntroTour finishLabel="Got it" onFinish={vi.fn()} onSkip={onSkip} />);
    expect(screen.queryByRole('button', { name: 'Previous step' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Tell me more' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous step' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Welcome to Humiq Loop');
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('shows every stage label on the track', () => {
    render(<InterviewIntroTour finishLabel="Got it" onFinish={vi.fn()} onSkip={vi.fn()} />);
    for (const s of INTRO_STEPS) expect(screen.getByText(s.stop, { selector: 'text' })).toBeInTheDocument();
  });
});

describe('interview intro helpers', () => {
  it('remembers per user', () => {
    localStorage.removeItem('humiq.interviewIntroSeen.u-9');
    expect(hasSeenInterviewIntro('u-9')).toBe(false);
    markInterviewIntroSeen('u-9');
    expect(hasSeenInterviewIntro('u-9')).toBe(true);
    expect(hasSeenInterviewIntro('someone-else')).toBe(false);
    expect(hasSeenInterviewIntro(undefined)).toBe(true); // never block when there is no user
  });

  it('only continues to same-site paths', () => {
    expect(safeNextPath('/candidate/recruitment/applications?start=a1')).toBe('/candidate/recruitment/applications?start=a1');
    expect(safeNextPath('https://evil.example.com')).toBe('/candidate/recruitment/applications');
    expect(safeNextPath('//evil.example.com')).toBe('/candidate/recruitment/applications');
    expect(safeNextPath(undefined)).toBe('/candidate/recruitment/applications');
    expect(introUrl('/candidate/open-interviews/i1')).toBe('/candidate/how-it-works?next=%2Fcandidate%2Fopen-interviews%2Fi1');
  });
});
