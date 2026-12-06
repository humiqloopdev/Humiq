import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_PROCTORING, ProctoringOptions, snapshotMinutes } from './proctoring-settings';

describe('ProctoringOptions', () => {
  it('lists each monitoring feature and toggles them individually', async () => {
    const onChange = vi.fn();
    render(<ProctoringOptions value={DEFAULT_PROCTORING} onChange={onChange} />);
    for (const name of ['IP address monitoring', 'Web activity monitoring', 'Internet speed monitoring', 'Video monitoring', 'Session proctoring']) {
      expect(screen.getByRole('checkbox', { name })).toBeChecked();
    }
    await userEvent.click(screen.getByRole('checkbox', { name: 'Internet speed monitoring' }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_PROCTORING, speed: false });
  });

  it('shows the snapshot interval only while video monitoring is on, and defaults to 1, 3, 5, 7, 9', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<ProctoringOptions value={DEFAULT_PROCTORING} onChange={onChange} />);
    expect(screen.getByText(/At 1, 3, 5, 7, 9/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Snapshot interval'), '5');
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_PROCTORING, snapshotIntervalMinutes: 5 });
    rerender(<ProctoringOptions value={{ ...DEFAULT_PROCTORING, video: false }} onChange={onChange} />);
    expect(screen.queryByLabelText('Snapshot interval')).not.toBeInTheDocument();
  });

  it('lets the recruiter switch Session proctoring on or off by itself', async () => {
    const onChange = vi.fn();
    render(<ProctoringOptions value={DEFAULT_PROCTORING} onChange={onChange} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Session proctoring' }));
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_PROCTORING, session: false });
  });

  it('computes the schedule', () => {
    expect(snapshotMinutes(2)).toEqual([1, 3, 5, 7, 9]);
    expect(snapshotMinutes(5)).toEqual([1, 6]);
  });
});
