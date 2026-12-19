import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { AiDisclaimer, fmtDuration, fmtScore, formatExperience, formatSalary, Pagination, scoreColor, SkillInput } from './recruitment-parts';

describe('formatSalary', () => {
  const base = { salaryCurrency: 'USD', salaryPeriod: 'YEAR' };
  it('formats a range', () => expect(formatSalary({ ...base, salaryFrom: 60000, salaryTo: 90000 })).toBe('$60k – $90k/yr'));
  it('formats a single figure', () => expect(formatSalary({ ...base, salaryFrom: 5000, salaryTo: 5000, salaryPeriod: 'MONTH' })).toBe('$5k/mo'));
  it('says not disclosed when empty', () => expect(formatSalary({ ...base, salaryFrom: 0, salaryTo: 0 })).toBe('Not disclosed'));
  it('uses the currency symbol', () => expect(formatSalary({ salaryCurrency: 'INR', salaryPeriod: 'YEAR', salaryFrom: 600000, salaryTo: 900000 })).toBe('₹600k – ₹900k/yr'));
});

describe('formatters', () => {
  it('formats experience', () => {
    expect(formatExperience(2, 5)).toBe('2–5 yrs');
    expect(formatExperience(3, null)).toBe('3+ yrs');
    expect(formatExperience(null, null, 'SENIOR')).toBe('Senior');
  });
  it('formats scores and durations', () => {
    expect(fmtScore(72.4)).toBe('72');
    expect(fmtScore(null)).toBe('—');
    expect(fmtDuration(125)).toBe('2m 5s');
    expect(fmtDuration(3900)).toBe('1h 5m');
    expect(fmtDuration(null)).toBe('—');
  });
  it('colours scores by band', () => {
    expect(scoreColor(90)).toBe('text-green');
    expect(scoreColor(20)).toBe('text-red');
    expect(scoreColor(null)).toBe('text-gray-400');
  });
});

describe('SkillInput', () => {
  function Harness() {
    const [v, setV] = useState<string[]>([]);
    return <SkillInput label="Skills" value={v} onChange={setV} />;
  }
  it('adds skills on Enter and comma, ignoring duplicates, and removes them', () => {
    render(<Harness />);
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: 'React' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.change(box, { target: { value: 'react,Node' } });
    expect(screen.getAllByText(/^(React|Node)$/)).toHaveLength(2);
    fireEvent.click(screen.getByLabelText('Remove React'));
    expect(screen.queryByText('React')).toBeNull();
  });
});

describe('Pagination', () => {
  it('hides when everything fits on one page', () => {
    const { container } = render(<Pagination page={1} pageSize={10} total={5} onPage={() => undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('moves between pages', () => {
    const onPage = vi.fn();
    render(<Pagination page={2} pageSize={10} total={35} onPage={onPage} />);
    fireEvent.click(screen.getByLabelText('Next page'));
    expect(onPage).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByLabelText('Previous page'));
    expect(onPage).toHaveBeenCalledWith(1);
  });
});

describe('AiDisclaimer', () => {
  it('labels the scorecard as AI generated and not a verified decision', () => {
    render(<AiDisclaimer />);
    expect(screen.getByRole('note')).toHaveTextContent(/AI-generated evaluation/i);
    expect(screen.getByRole('note')).toHaveTextContent(/not an independently verified hiring decision/i);
  });
});
