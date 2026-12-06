// src/components/ui/admin/admin-llm-key.tsx
// Gemini API key card and the per-employer usage table for the admin LLM Settings page.
import { useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { Alert, Badge, Btn, Card } from '@/components/ui/common';
import { apiErrorMessage } from '@/lib/utils';
import { useClearLlmApiKey, useSaveLlmApiKey, type EmployerUsage, type LlmKeyStatus } from '@/api/admin/useAdminQueries';

const SOURCE: Record<LlmKeyStatus['source'], { label: string; v: 'green' | 'blue' | 'amber' }> = {
  database: { label: 'Saved here', v: 'green' },
  environment: { label: 'From the server environment', v: 'blue' },
  none: { label: 'Not configured', v: 'amber' },
};

export function LlmApiKeyCard({ status }: { status: LlmKeyStatus }) {
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const save = useSaveLlmApiKey();
  const clear = useClearLlmApiKey();
  const src = SOURCE[status.source];
  const trimmed = value.trim();

  const submit = () => {
    if (!trimmed) return;
    save.mutate(trimmed, { onSuccess: () => { setValue(''); setShow(false); } });
  };

  return (
    <Card>
      <h3 className="font-display font-bold text-navy mb-3 flex items-center gap-2"><KeyRound size={16} className="text-gray-400" />Gemini API key</h3>
      <div className="flex flex-wrap items-center gap-2 mb-4" data-testid="key-status">
        <Badge v={src.v}>{src.label}</Badge>
        {status.last4 && <span className="font-mono text-sm text-gray-600">••••••••{status.last4}</span>}
        {status.updatedAt && <span className="text-xs text-gray-400">updated {new Date(status.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>}
      </div>

      <label htmlFor="gemini-key" className="text-sm font-semibold text-navy block mb-1">{status.configured ? 'Replace with a new key' : 'Add a key'}</label>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }} autoComplete="off">
        <div className="relative flex-1">
          <input id="gemini-key" type={show ? 'text' : 'password'} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Paste your Gemini API key"
            autoComplete="off" spellCheck={false} maxLength={300}
            className="w-full border border-gray-200 rounded-xl pl-3 pr-10 py-2 text-sm font-mono outline-none focus:border-green" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide key' : 'Show key'}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
        </div>
        <Btn v="primary" type="submit" loading={save.isPending} disabled={!trimmed}>Save key</Btn>
      </form>

      {save.error ? <div className="mt-3"><Alert v="error">{apiErrorMessage(save.error, 'Could not save the key.')}</Alert></div> : null}
      {save.isSuccess && !save.error ? <div className="mt-3"><Alert v="success">Key verified with Google and saved. New requests use it right away.</Alert></div> : null}

      <p className="text-xs text-gray-400 mt-3">
        The key is checked with Google before it is saved, stored encrypted, and never shown again, only its last four characters.
        {status.source === 'database' ? ' Removing it makes the server fall back to its GEMINI_API_KEY setting.' : ''}
      </p>

      {status.source === 'database' && (
        <div className="mt-3">
          {!confirmRemove ? (
            <button type="button" className="text-xs font-semibold text-red hover:underline" onClick={() => setConfirmRemove(true)}>Remove saved key</button>
          ) : (
            <div className="flex items-center gap-2 text-xs" role="alert">
              <span className="text-gray-600">Remove the saved key?</span>
              <Btn v="outline" sz="sm" loading={clear.isPending} onClick={() => clear.mutate(undefined, { onSettled: () => setConfirmRemove(false) })}>Yes, remove</Btn>
              <button type="button" className="font-semibold text-gray-500 hover:underline" onClick={() => setConfirmRemove(false)}>Cancel</button>
            </div>
          )}
          {clear.error ? <div className="mt-2"><Alert v="error">{apiErrorMessage(clear.error, 'Could not remove the key.')}</Alert></div> : null}
        </div>
      )}
    </Card>
  );
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** Usage for the month, one row per employer, largest first. */
export function EmployerUsageTable({ rows, month }: { rows: EmployerUsage[]; month: string }) {
  return (
    <div className="mt-6" data-testid="employer-usage">
      <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">By employer · {month}</h4>
      {rows.length === 0 ? <p className="text-sm text-gray-400">No usage recorded yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm" aria-label="Usage by employer">
            <thead><tr className="border-b border-gray-200 text-gray-500 text-xs"><th className="py-2 pr-3 font-semibold">Employer</th><th className="py-2 px-3 font-semibold text-right">Calls</th><th className="py-2 px-3 font-semibold text-right">Tokens</th><th className="py-2 pl-3 font-semibold w-32">Share</th></tr></thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map((r) => (
                <tr key={r.employerId ?? 'platform'}>
                  <td className="py-2 pr-3"><div className="font-semibold text-navy">{r.company}</div>{r.email && r.email !== r.company && <div className="text-xs text-gray-400">{r.email}</div>}</td>
                  <td className="py-2 px-3 text-right text-gray-600">{fmt(r.calls)}</td>
                  <td className="py-2 px-3 text-right font-semibold text-navy" title={`${fmt(r.promptTokens)} in, ${fmt(r.completionTokens)} out`}>{fmt(r.tokens)}</td>
                  <td className="py-2 pl-3">
                    <div className="flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-gray-100"><div className="h-full rounded-full bg-green" style={{ width: `${Math.min(100, r.percentOfTotal)}%` }} /></div><span className="w-10 text-right text-xs text-gray-500">{r.percentOfTotal}%</span></div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
