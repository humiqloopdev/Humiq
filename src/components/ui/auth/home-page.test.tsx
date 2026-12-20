// src/components/ui/auth/home-page.test.tsx
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/components/ui/layout', () => ({ PublicNav: () => <nav data-testid="nav" /> }));

// The popular tags and the open-job count come from the API; each test sets what the API returns.
const popular: { data: unknown; isLoading: boolean } = { data: undefined, isLoading: false };
vi.mock('@/api/recruitment/useRecruitment', () => ({ usePopularJobs: () => popular }));

import { HomePage } from './home-page';

const FROM_DB = {
  total: 14,
  titles: [
    { title: 'Business Analyst', count: 10 },
    { title: 'Data Analyst', count: 3 },
    { title: 'DevOps Engineer', count: 1 },
  ],
};

beforeEach(() => {
  navigate.mockClear();
  popular.data = FROM_DB;
});

describe('HomePage', () => {
  it('shows the search-first headline', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Find Your Next Job' })).toBeInTheDocument();
  });

  it('does not list jobs on the home page: only the count link opens the jobs screen', async () => {
    render(<HomePage />);
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /View 14 open jobs/ }));
    expect(navigate).toHaveBeenCalledWith({ to: '/jobs', search: {} });
  });

  it('popular tags come from the database, with each title count', () => {
    render(<HomePage />);
    expect(screen.getByRole('button', { name: /Business Analyst\s*10/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Data Analyst\s*3/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Software engineer' })).not.toBeInTheDocument();
  });

  it('clicking a popular tag opens the jobs screen searched for that title', async () => {
    render(<HomePage />);
    await userEvent.click(screen.getByRole('button', { name: /Business Analyst\s*10/ }));
    expect(navigate).toHaveBeenCalledWith({ to: '/jobs', search: { search: 'Business Analyst' } });
  });

  it('shows no tags or count link when the database has no open jobs', () => {
    popular.data = { total: 0, titles: [] };
    render(<HomePage />);
    expect(screen.queryByText('Popular searches')).not.toBeInTheDocument();
    expect(screen.queryByText(/open jobs?$/)).not.toBeInTheDocument();
  });

  it('a keyword search opens the jobs screen with the search term', async () => {
    render(<HomePage />);
    await userEvent.type(screen.getByLabelText('Job title, keywords or company'), '  React developer ');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(navigate).toHaveBeenCalledWith({ to: '/jobs', search: { search: 'React developer', location: undefined } });
  });

  it('a city search opens the jobs screen with the location', async () => {
    render(<HomePage />);
    await userEvent.type(screen.getByLabelText('City, state or Remote'), 'Chennai');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(navigate).toHaveBeenCalledWith({ to: '/jobs', search: { search: undefined, location: 'Chennai' } });
  });

  it('NEGATIVE: typing "Remote" as the location means remote work mode, not a city called Remote', async () => {
    render(<HomePage />);
    await userEvent.type(screen.getByLabelText('City, state or Remote'), 'remote');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(navigate).toHaveBeenCalledWith({ to: '/jobs', search: { search: undefined, workMode: 'REMOTE' } });
  });
});
