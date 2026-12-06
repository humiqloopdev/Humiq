import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const api = { saveLlmApiKey: vi.fn(), clearLlmApiKey: vi.fn() };
vi.mock('@/api/admin/adminApi', () => ({
  saveLlmApiKey: (...a: unknown[]) => api.saveLlmApiKey(...a),
  clearLlmApiKey: (...a: unknown[]) => api.clearLlmApiKey(...a),
}));

import { EmployerUsageTable, LlmApiKeyCard } from './admin-llm-key';

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{ui}</QueryClientProvider>);
const none = { configured: false, source: 'none' as const, last4: null, updatedAt: null };
const env = { configured: true, source: 'environment' as const, last4: 'wxyz', updatedAt: null };
const db = { configured: true, source: 'database' as const, last4: 'abcd', updatedAt: '2026-12-01T10:00:00Z' };
const KEY = 'AIzaSyExampleKey1234567890abcd';

beforeEach(() => { vi.clearAllMocks(); api.saveLlmApiKey.mockResolvedValue({ data: db }); api.clearLlmApiKey.mockResolvedValue({ data: env }); });

describe('LlmApiKeyCard', () => {
  it('shows where the key comes from and only its last four characters', () => {
    const { unmount } = wrap(<LlmApiKeyCard status={none} />);
    expect(screen.getByTestId('key-status')).toHaveTextContent('Not configured');
    unmount();
    const r2 = wrap(<LlmApiKeyCard status={env} />);
    expect(screen.getByTestId('key-status')).toHaveTextContent('From the server environment');
    expect(screen.getByTestId('key-status')).toHaveTextContent('wxyz');
    r2.unmount();
    wrap(<LlmApiKeyCard status={db} />);
    expect(screen.getByTestId('key-status')).toHaveTextContent('Saved here');
    expect(screen.getByTestId('key-status')).toHaveTextContent('abcd');
    expect(screen.queryByText(KEY)).not.toBeInTheDocument();
  });

  it('keeps the key hidden while typing, can reveal it, and cannot save an empty value', async () => {
    wrap(<LlmApiKeyCard status={none} />);
    const input = screen.getByLabelText('Add a key') as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(screen.getByRole('button', { name: 'Save key' })).toBeDisabled();
    await userEvent.type(input, `  ${KEY}  `);
    await userEvent.click(screen.getByRole('button', { name: 'Show key' }));
    expect(input.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Save key' })).toBeEnabled();
  });

  it('saves the trimmed key, clears the field and confirms', async () => {
    wrap(<LlmApiKeyCard status={env} />);
    const input = screen.getByLabelText('Replace with a new key') as HTMLInputElement;
    await userEvent.type(input, `  ${KEY}  `);
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await waitFor(() => expect(api.saveLlmApiKey).toHaveBeenCalledWith(KEY));
    expect(await screen.findByText(/verified with Google and saved/)).toBeInTheDocument();
    expect(input.value).toBe('');
  });

  it('shows the server\'s reason when Gemini rejects the key, and keeps what was typed', async () => {
    api.saveLlmApiKey.mockRejectedValue({ response: { status: 400, data: { message: 'Gemini rejected this API key. Check that you copied the whole key.' } } });
    wrap(<LlmApiKeyCard status={none} />);
    const input = screen.getByLabelText('Add a key') as HTMLInputElement;
    await userEvent.type(input, KEY);
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByText(/Gemini rejected this API key/)).toBeInTheDocument();
    expect(input.value).toBe(KEY);
    expect(screen.queryByText(/verified with Google/)).not.toBeInTheDocument();
  });

  it('offers removal only for a saved key, and asks to confirm', async () => {
    const { unmount } = wrap(<LlmApiKeyCard status={env} />);
    expect(screen.queryByText('Remove saved key')).not.toBeInTheDocument();
    unmount();
    wrap(<LlmApiKeyCard status={db} />);
    await userEvent.click(screen.getByText('Remove saved key'));
    expect(api.clearLlmApiKey).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));
    await waitFor(() => expect(api.clearLlmApiKey).toHaveBeenCalled());
  });

  it('can cancel the removal', async () => {
    wrap(<LlmApiKeyCard status={db} />);
    await userEvent.click(screen.getByText('Remove saved key'));
    await userEvent.click(screen.getByText('Cancel'));
    expect(screen.getByText('Remove saved key')).toBeInTheDocument();
    expect(api.clearLlmApiKey).not.toHaveBeenCalled();
  });
});

describe('EmployerUsageTable', () => {
  const rows = [
    { employerId: 'e2', company: 'Oneminstores', email: 'raj@x.com', tokens: 750_000, promptTokens: 500_000, completionTokens: 250_000, calls: 120, percentOfTotal: 75, lastUsedAt: '2026-12-05T10:00:00Z' },
    { employerId: null, company: 'Platform (not tied to an employer)', email: null, tokens: 250_000, promptTokens: 200_000, completionTokens: 50_000, calls: 40, percentOfTotal: 25, lastUsedAt: '2026-12-04T10:00:00Z' },
  ];
  it('lists each employer with calls, tokens and share', () => {
    wrap(<EmployerUsageTable rows={rows} month="2026-12" />);
    const t = screen.getByRole('table', { name: 'Usage by employer' });
    expect(within(t).getByText('Oneminstores')).toBeInTheDocument();
    expect(within(t).getByText('raj@x.com')).toBeInTheDocument();
    expect(within(t).getByText('750,000')).toBeInTheDocument();
    expect(within(t).getByText('120')).toBeInTheDocument();
    expect(within(t).getByText('75%')).toBeInTheDocument();
    expect(within(t).getByText('Platform (not tied to an employer)')).toBeInTheDocument();
    expect(screen.getByText(/By employer · 2026-12/)).toBeInTheDocument();
  });
  it('says so when nothing has been used', () => {
    wrap(<EmployerUsageTable rows={[]} month="2026-12" />);
    expect(screen.getByText('No usage recorded yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
