import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = { getProctoringReport: vi.fn(), getProctoringSnapshot: vi.fn() };
vi.mock('@/api/aiInterviews/aiInterviewsApi', () => ({
  getProctoringReport: (...a: unknown[]) => api.getProctoringReport(...a),
  getProctoringSnapshot: (...a: unknown[]) => api.getProctoringSnapshot(...a),
}));

import { fmtOutside, ProctoringReportSection, ProctoringReportView } from './proctoring-report';

const config = { ip: true, web: true, speed: true, video: true, session: true, snapshotIntervalMinutes: 2 };
const quietSession = { enabled: true, status: 'NO_UNUSUAL_ACTIVITY' as const, totalAwayEvents: 0, totalAwayMs: 0, lowLight: false, screenSharing: 'NOT_SHARED' as const, episodes: [] };
const base = {
  enabled: true, config, status: 'NO_ACTIVITY' as const,
  summary: { tabSwitches: 2, focusLosses: 2, timeOutsideMs: 0, ipChanges: 0, networkInterruptions: 0, snapshots: 5, monitoringEvents: 4, pastes: 0, cameraProblems: 0 },
  ips: [{ no: 1, ip: '14.143.179.162', location: 'Bengaluru, KA, IN', at: '2022-09-19T11:32:05Z' }],
  speeds: [{ no: 1, kbps: 618, at: '2022-09-19T11:32:07Z' }],
  snapshots: [1, 3, 5, 7, 9].map((m) => ({ id: `e${m}`, at: '2022-09-19T11:40:00Z', elapsedSec: m * 60 })),
  camera: [{ status: 'GRANTED', at: '2022-09-19T11:32:00Z' }],
  session: quietSession,
};

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:snap');
  URL.revokeObjectURL = vi.fn();
  api.getProctoringSnapshot.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }));
});

describe('fmtOutside', () => {
  it('formats like the reference report', () => {
    expect(fmtOutside(0)).toBe('0 minute');
    expect(fmtOutside(20_000)).toBe('20 seconds');
    expect(fmtOutside(60_000)).toBe('1 minute');
    expect(fmtOutside(180_000)).toBe('3 minutes');
  });
});

describe('ProctoringReportView', () => {
  it('shows summary, IP, web, speed and the video timeline', async () => {
    wrap(<ProctoringReportView sessionId="s1" report={base} />);
    expect(screen.getByText('Anti-Cheating & Proctoring Report')).toBeInTheDocument();
    expect(screen.getAllByText('No unusual activity detected').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('proctor-stat')).toHaveLength(6);

    const ip = screen.getByRole('table', { name: 'IP proctoring' });
    expect(within(ip).getByText('14.143.179.162')).toBeInTheDocument();
    expect(within(ip).getByText('Bengaluru, KA, IN')).toBeInTheDocument();

    expect(screen.getByText(/Number of tab switches during the test:/).textContent).toContain('2');
    expect(screen.getByText(/Time spent outside test window:/).textContent).toContain('0 minute');

    expect(within(screen.getByRole('table', { name: 'Speed proctoring' })).getByText('618 KBps')).toBeInTheDocument();

    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(5));
    expect(screen.getByText('1 min')).toBeInTheDocument();
    expect(screen.getByText('3 mins')).toBeInTheDocument();
    expect(screen.getByText('9 mins')).toBeInTheDocument();
  });

  it('enlarges a snapshot on click and closes again', async () => {
    wrap(<ProctoringReportView sessionId="s1" report={base} />);
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(5));
    await userEvent.click(screen.getByRole('button', { name: /Open webcam snapshot from 3 mins/ }));
    expect(await screen.findByAltText(/Enlarged webcam snapshot/)).toBeInTheDocument();
  });

  it('shows a professional empty state with no snapshots', () => {
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, snapshots: [] }} />);
    expect(screen.getByTestId('no-snapshots')).toHaveTextContent('No webcam snapshots were captured');
  });

  it('explains a denied camera without calling it cheating', () => {
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, snapshots: [], camera: [{ status: 'DENIED', at: '2022-09-19T11:32:00Z' }] }} />);
    expect(screen.getByText(/did not allow camera access/)).toBeInTheDocument();
    expect(screen.getByText(/does not mean a candidate cheated/)).toBeInTheDocument();
  });

  it('hides sections whose monitoring was switched off', () => {
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, config: { ...config, ip: false, speed: false, video: false, session: false }, session: { ...quietSession, enabled: false, status: 'UNAVAILABLE' as const } }} />);
    expect(screen.queryByRole('table', { name: 'IP proctoring' })).not.toBeInTheDocument();
    expect(screen.queryByText('Video proctoring')).not.toBeInTheDocument();
    expect(screen.getByText('Web proctoring')).toBeInTheDocument();
  });

  it('shows the status for heavier evidence and for unavailable monitoring', () => {
    const { unmount } = wrap(<ProctoringReportView sessionId="s1" report={{ ...base, status: 'REVIEW_RECOMMENDED' }} />);
    expect(screen.getByText('Review recommended')).toBeInTheDocument();
    unmount();
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, status: 'UNAVAILABLE' }} />);
    expect(screen.getByText('Monitoring unavailable')).toBeInTheDocument();
  });

  it('tells the recruiter when a snapshot image cannot be loaded', async () => {
    api.getProctoringSnapshot.mockRejectedValue(new Error('gone'));
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, snapshots: [base.snapshots[0]] }} />);
    expect(await screen.findByText('Image unavailable')).toBeInTheDocument();
  });
});

describe('ProctoringReportSection', () => {
  it('shows a skeleton, then the report', async () => {
    api.getProctoringReport.mockResolvedValue(base);
    wrap(<ProctoringReportSection sessionId="s1" />);
    expect(screen.getByLabelText('Loading proctoring report')).toBeInTheDocument();
    expect(await screen.findByText('Anti-Cheating & Proctoring Report')).toBeInTheDocument();
  });
  it('renders nothing when anti-cheating was not enabled', async () => {
    api.getProctoringReport.mockResolvedValue({ ...base, enabled: false, status: 'UNAVAILABLE' });
    const { container } = wrap(<ProctoringReportSection sessionId="s1" />);
    await waitFor(() => expect(api.getProctoringReport).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
  it('shows an error when the report cannot be loaded', async () => {
    api.getProctoringReport.mockRejectedValue(new Error('500'));
    wrap(<ProctoringReportSection sessionId="s1" />);
    expect(await screen.findByText(/Could not load the anti-cheating report/)).toBeInTheDocument();
  });
});

const away = (over = {}) => ({
  id: 'away-0001', reason: 'NO_FACE', startAt: '2022-09-19T11:37:00Z', endAt: '2022-09-19T11:39:00Z', durationMs: 120_000, open: false,
  shots: [
    { id: 'a1', at: '2022-09-19T11:37:01Z', elapsedSec: 5, source: 'CAMERA' as const },
    { id: 'a2', at: '2022-09-19T11:37:02Z', elapsedSec: 20, source: 'CAMERA' as const },
    { id: 'a3', at: '2022-09-19T11:42:00Z', elapsedSec: 300, source: 'SCREEN' as const },
  ], ...over,
});
const withAway = (episodes: ReturnType<typeof away>[], over = {}) => ({
  ...base,
  session: { ...quietSession, status: 'RETURNED' as const, totalAwayEvents: episodes.length, totalAwayMs: episodes.reduce((n, e) => n + (e.durationMs ?? 0), 0), episodes, ...over },
});

describe('Session proctoring section', () => {
  it('sits below Video proctoring', () => {
    wrap(<ProctoringReportView sessionId="s1" report={base} />);
    const video = screen.getByRole('region', { name: 'Video proctoring' });
    const session = screen.getByRole('region', { name: 'Session proctoring' });
    expect(video.compareDocumentPosition(session) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows no warning when the candidate stayed in view', () => {
    wrap(<ProctoringReportView sessionId="s1" report={base} />);
    expect(screen.queryByTestId('away-warning')).not.toBeInTheDocument();
    expect(screen.getByText(/stayed in front of the camera/)).toBeInTheDocument();
  });

  it('shows the red warning, numbered screenshots with their minute, and the event table', async () => {
    wrap(<ProctoringReportView sessionId="s1" report={withAway([away()])} />);
    const warn = screen.getByTestId('away-warning');
    expect(warn).toHaveTextContent('Candidate moved away from the screen during the test');
    expect(warn).toHaveTextContent('Please review the screenshots.');
    expect(warn.className).toContain('border-red');

    const timeline = screen.getByTestId('session-timeline');
    await waitFor(() => expect(within(timeline).getAllByRole('img')).toHaveLength(3));
    expect(within(timeline).getByText('Screenshot 1')).toBeInTheDocument();
    expect(within(timeline).getByText('Screenshot 3')).toBeInTheDocument();
    const shots = screen.getByRole('table', { name: 'Screenshots' });
    expect(within(shots).getAllByText('0 min')).toHaveLength(2);
    expect(within(shots).getByText('5 mins (screen)')).toBeInTheDocument();

    const events = screen.getByRole('table', { name: 'Screen-away events' });
    expect(within(events).getByText('2 minutes')).toBeInTheDocument();
    expect(within(events).getByText('Face not visible')).toBeInTheDocument();
    expect(screen.getByText('Candidate returned to screen')).toBeInTheDocument();
  });

  it('lists every episode separately, in order', () => {
    const second = away({ id: 'away-0002', startAt: '2022-09-19T11:50:00Z', endAt: '2022-09-19T11:50:30Z', durationMs: 30_000, reason: 'HEAD_TURNED', shots: [] });
    wrap(<ProctoringReportView sessionId="s1" report={withAway([away(), second])} />);
    const rows = within(screen.getByRole('table', { name: 'Screen-away events' })).getAllByRole('row');
    expect(rows).toHaveLength(3); // header + 2
    expect(within(rows[2]).getByText('Head turned away')).toBeInTheDocument();
    expect(within(rows[2]).getByText('30 sec')).toBeInTheDocument();
  });

  it('says so when there was no recorded return', () => {
    wrap(<ProctoringReportView sessionId="s1" report={withAway([away({ endAt: null, open: true, durationMs: 90_000 })], { status: 'MOVED_AWAY' })} />);
    expect(screen.getByText('Did not return on record')).toBeInTheDocument();
    expect(screen.getByText('Candidate moved away from screen')).toBeInTheDocument();
    expect(screen.getByText(/until session end/)).toBeInTheDocument();
  });

  it('opens an evidence screenshot enlarged', async () => {
    wrap(<ProctoringReportView sessionId="s1" report={withAway([away()])} />);
    const timeline = screen.getByTestId('session-timeline');
    await waitFor(() => expect(within(timeline).getAllByRole('img')).toHaveLength(3));
    await userEvent.click(within(timeline).getByRole('button', { name: /Open webcam snapshot from Screenshot 2/ }));
    expect(await screen.findByAltText(/Enlarged webcam snapshot/)).toBeInTheDocument();
  });

  it('explains camera unavailable, monitoring unavailable and low light', () => {
    const { unmount } = wrap(<ProctoringReportView sessionId="s1" report={{ ...base, session: { ...quietSession, status: 'CAMERA_UNAVAILABLE' } }} />);
    expect(screen.getByText('Camera unavailable')).toBeInTheDocument();
    expect(screen.getByText(/camera was not available/)).toBeInTheDocument();
    unmount();
    const r2 = wrap(<ProctoringReportView sessionId="s1" report={{ ...base, session: { ...quietSession, status: 'UNAVAILABLE' } }} />);
    expect(screen.getAllByText('Monitoring unavailable').length).toBeGreaterThan(0);
    r2.unmount();
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, session: { ...quietSession, lowLight: true } }} />);
    expect(screen.getByText(/very dark/)).toBeInTheDocument();
  });

  it('is hidden when session proctoring was not enabled', () => {
    wrap(<ProctoringReportView sessionId="s1" report={{ ...base, session: { ...quietSession, enabled: false } }} />);
    expect(screen.queryByRole('region', { name: 'Session proctoring' })).not.toBeInTheDocument();
  });
});
