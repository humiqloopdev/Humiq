import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = { getSessionBenchmark: vi.fn() };
vi.mock('@/api/aiInterviews/aiInterviewsApi', () => ({ getSessionBenchmark: (...a: unknown[]) => api.getSessionBenchmark(...a) }));

import { BenchmarkSection, BenchmarkView, RadarChart, ScoreScale, wrapLabel } from './benchmark-section';
import type { Benchmark } from '@/api/aiInterviews/aiInterviewsApi';

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const th = { company: 3, platform: 5 };
const crit = (name: string, candidate: number, company: number | null = null, platform: number | null = null) => ({ name, candidate, company, companySample: company === null ? 1 : 6, platform, platformSample: platform === null ? 0 : 12 });
const FIVE = [crit('Data Interpretation', 60, 45, 50), crit('Numerical Reasoning', 20, 48, 47), crit('Spatial Reasoning', 55, 58, 55), crit('Verbal Reasoning', 80, 55, 60), crit('English', 95, 50, 40)];
const full: Benchmark = {
  hasReport: true, thresholds: th,
  core: { criteria: FIVE, overall: { candidate: 62, company: 51, companySample: 6, platform: 50, platformSample: 12 } },
  promptEngineering: { candidate: 52, company: 78, companySample: 4, platform: null, platformSample: 2 },
};

beforeEach(() => vi.clearAllMocks());

describe('wrapLabel', () => {
  it('keeps short names on one line and wraps long ones over two', () => {
    expect(wrapLabel('English')).toEqual(['English']);
    expect(wrapLabel('Data Interpretation')).toEqual(['Data', 'Interpretation']);
    expect(wrapLabel('A very long criterion name that keeps going on and on')).toHaveLength(2);
  });
});

describe('RadarChart', () => {
  it('draws one axis label per criterion and a polygon for each complete series', () => {
    const { container } = render(<RadarChart criteria={FIVE} />);
    for (const c of FIVE) expect(container.textContent).toContain(c.name.split(' ')[0]);
    expect([...container.querySelectorAll('[data-series]')].map((g) => g.getAttribute('data-series')).sort()).toEqual(['candidate', 'company', 'platform']);
    expect(screen.getByRole('list', { name: 'Chart legend' })).toHaveTextContent('Candidate score');
  });

  it('leaves out an average that is missing on any axis instead of drawing a misleading shape', () => {
    const partial = FIVE.map((c, i) => (i === 2 ? { ...c, company: null } : c));
    const { container } = render(<RadarChart criteria={partial} />);
    expect(container.querySelector('[data-series="company"]')).toBeNull();
    expect(container.querySelector('[data-series="candidate"]')).not.toBeNull();
    expect(screen.getByRole('list', { name: 'Chart legend' })).not.toHaveTextContent('Company average');
  });

  it('offers the numbers as a table for screen readers', () => {
    render(<RadarChart criteria={FIVE} />);
    const t = screen.getByRole('table', { name: 'Benchmark by criterion' });
    expect(within(t).getByText('English')).toBeInTheDocument();
    expect(within(t).getAllByText('95%')).toHaveLength(1);
  });
});

describe('ScoreScale', () => {
  it('labels the candidate and company markers like the reference (52% vs 78%)', () => {
    const { container } = render(<ScoreScale label="Prompt Engineering" score={{ candidate: 52, company: 78, companySample: 4, platform: null, platformSample: 0 }} thresholds={th} />);
    expect(container.textContent).toContain('Candidate score: 52%');
    expect(container.textContent).toContain('Company average: 78%');
    expect(screen.getByRole('img')).toHaveAccessibleName(/Candidate score 52%, Company average 78%/);
    expect(container.querySelector('[data-marker="candidate"]')).not.toBeNull();
  });

  it('explains a missing average rather than inventing one', () => {
    render(<ScoreScale label="X" score={{ candidate: 40, company: null, companySample: 1, platform: null, platformSample: 0 }} thresholds={th} />);
    expect(screen.getByText(/Company average appears once at least 3 other candidates/)).toBeInTheDocument();
    expect(screen.getByText(/Platform average appears once at least 5 candidates from other employers/)).toBeInTheDocument();
  });

  it('keeps markers on the scale at the extremes', () => {
    const { container } = render(<ScoreScale label="X" score={{ candidate: 0, company: 100, companySample: 5, platform: null, platformSample: 0 }} thresholds={th} />);
    const rect = (k: string) => Number(container.querySelector(`[data-marker="${k}"] rect`)!.getAttribute('x'));
    expect(rect('candidate')).toBeGreaterThanOrEqual(0);
    expect(rect('company')).toBeGreaterThanOrEqual(0);
  });
});

describe('BenchmarkView', () => {
  it('shows both the Core interview and the Prompt Engineering sections when both are enabled', () => {
    render(<BenchmarkView data={full} />);
    expect(screen.getByRole('heading', { name: 'Core interview' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Prompt Engineering' })).toBeInTheDocument();
    expect(screen.getByTestId('benchmark-radar')).toBeInTheDocument();
    expect(screen.getByTestId('scale-Prompt Engineering').textContent).toContain('Company average: 78%');
    expect(screen.getByTestId('scale-Core interview').textContent).toContain('Candidate score: 62%');
  });

  it('omits the Prompt Engineering section when it is not enabled', () => {
    render(<BenchmarkView data={{ ...full, promptEngineering: null }} />);
    expect(screen.queryByRole('heading', { name: 'Prompt Engineering' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Core interview' })).toBeInTheDocument();
  });

  it('says when prompt engineering is on but no answers were scored', () => {
    render(<BenchmarkView data={{ ...full, promptEngineering: { candidate: null, company: null, companySample: 0, platform: null, platformSample: 0 } }} />);
    expect(screen.getByText(/No prompt-engineering answers were scored/)).toBeInTheDocument();
  });

  it('skips the radar below three criteria but still shows the scale and says why', () => {
    render(<BenchmarkView data={{ ...full, core: { ...full.core, criteria: FIVE.slice(0, 2) } }} />);
    expect(screen.queryByTestId('benchmark-radar')).not.toBeInTheDocument();
    expect(screen.getByText(/needs at least three criteria/)).toBeInTheDocument();
    expect(screen.getByTestId('scale-Core interview')).toBeInTheDocument();
  });

  it('lets you pick a criterion to see on its own line', async () => {
    render(<BenchmarkView data={full} />);
    expect(screen.getByTestId('scale-Data Interpretation')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'English' }));
    expect(screen.getByTestId('scale-English').textContent).toContain('Candidate score: 95%');
    expect(screen.queryByTestId('scale-Data Interpretation')).not.toBeInTheDocument();
  });

  it('asks for the AI report when there is nothing to compare yet', () => {
    render(<BenchmarkView data={{ hasReport: false, thresholds: th, core: { criteria: [], overall: { candidate: null, company: null, companySample: 0, platform: null, platformSample: 0 } }, promptEngineering: null }} />);
    expect(screen.getByText(/appears after the AI report is generated/)).toBeInTheDocument();
  });

  it('is honest that there is no external industry data', () => {
    render(<BenchmarkView data={full} />);
    expect(screen.getByText(/no external industry data/i)).toBeInTheDocument();
  });
});

describe('BenchmarkSection', () => {
  it('loads, then shows the benchmark', async () => {
    api.getSessionBenchmark.mockResolvedValue(full);
    wrap(<BenchmarkSection sessionId="s1" />);
    expect(screen.getByLabelText('Loading benchmark')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Benchmark' })).toBeInTheDocument();
    expect(api.getSessionBenchmark).toHaveBeenCalledWith('s1');
  });
  it('renders nothing when the benchmark cannot be loaded, so the report page still works', async () => {
    api.getSessionBenchmark.mockRejectedValue(new Error('500'));
    const { container } = wrap(<BenchmarkSection sessionId="s1" />);
    await vi.waitFor(() => expect(api.getSessionBenchmark).toHaveBeenCalled());
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
