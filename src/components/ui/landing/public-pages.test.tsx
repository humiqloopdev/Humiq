// src/components/ui/landing/public-pages.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/components/ui/layout', () => ({ PublicNav: () => <nav data-testid="nav" /> }));

import { PublicFooter } from './public-footer';
import { AboutPage } from './about-page';
import { HowItWorksPage } from './how-it-works-page';
import { CandidatesPage } from './candidates-page';

// Every path the footer links to must be a real public route.
const PUBLIC_ROUTES = ['/jobs', '/employers', '/candidates', '/about', '/how-it-works', '/blog', '/contact', '/login', '/signup'];

describe('PublicFooter', () => {
  it('links to the main sections of the site: About, How it works, Employers, Candidates, Jobs, Pricing, Blog', () => {
    render(<PublicFooter />);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    for (const h of ['/about', '/how-it-works', '/employers', '/candidates', '/jobs', '/employers#pricing', '/blog', '/contact']) {
      expect(hrefs).toContain(h);
    }
  });

  it('every footer link points to a public page that exists', () => {
    render(<PublicFooter />);
    for (const a of screen.getAllByRole('link')) {
      const path = (a.getAttribute('href') ?? '').split('#')[0];
      expect(PUBLIC_ROUTES).toContain(path);
    }
  });

  it('groups the links under Platform, Company and Get started', () => {
    render(<PublicFooter />);
    for (const name of ['Platform', 'Company', 'Get started']) {
      expect(screen.getByRole('navigation', { name })).toBeInTheDocument();
    }
    expect(within(screen.getByRole('navigation', { name: 'Company' })).getByRole('link', { name: 'About us' })).toHaveAttribute('href', '/about');
  });

  it('shows the brand tagline and the copyright line', () => {
    render(<PublicFooter />);
    expect(screen.getByText('Connecting Talent. Enabling Smarter Hiring.')).toBeInTheDocument();
    expect(screen.getByText(/All rights reserved/)).toBeInTheDocument();
  });
});

describe('public information pages', () => {
  it('About Us: headline, mission and the footer are all present', () => {
    render(<AboutPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Rethinking how talent is discovered and evaluated' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Our mission' })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('How it works: has the employer and candidate journeys', () => {
    render(<HowItWorksPage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('From opportunity to evaluation');
    expect(screen.getByRole('heading', { name: 'For employers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'For candidates' })).toBeInTheDocument();
  });

  it('How it works: makes no guaranteed-outcome or bias-elimination claim', () => {
    const { container } = render(<HowItWorksPage />);
    expect(container.textContent ?? '').not.toMatch(/guarantee|eliminat(e|es) bias|bias-free/i);
  });

  it('For candidates: the create-account button opens the candidate sign-up', async () => {
    render(<CandidatesPage />);
    screen.getByRole('button', { name: 'Create candidate account' }).click();
    expect(navigate).toHaveBeenCalledWith({ to: '/signup', search: { role: 'candidate' } });
  });
});
