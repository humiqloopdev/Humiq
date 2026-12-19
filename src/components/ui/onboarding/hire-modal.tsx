// src/components/ui/onboarding/hire-modal.tsx
// "Confirm Hiring": shown when HR clicks Hire on a shortlisted candidate. Confirming marks the candidate Hired,
// creates the onboarding record and emails the invitation.
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import { Alert, Btn, Input, LoadingState, Modal } from '@/components/ui/common';
import { apiErrorMessage } from '@/lib/utils';
import { HrOnboardingAPI, STATUS_LABEL, type HireResult } from '@/api/onboarding/onboardingApi';
import { Fact } from './onboarding-parts';

export function HireModal({ applicationId, onClose }: { applicationId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: p, isLoading, error: loadError } = useQuery({ queryKey: ['onboarding', 'hire-preview', applicationId], queryFn: () => HrOnboardingAPI.preview(applicationId), retry: false });
  const [department, setDepartment] = useState('');
  const [manager, setManager] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<HireResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { if (p) { setDepartment(p.department); setManager(p.hiringManager); } }, [p]);

  const confirm = async () => {
    setBusy(true); setError('');
    try {
      setResult(await HrOnboardingAPI.hire({ applicationId, department: department.trim() || undefined, hiringManager: manager.trim() || undefined }));
      // The pipeline, dashboard numbers and onboarding list all change.
      void qc.invalidateQueries({ queryKey: ['employer'] });
      void qc.invalidateQueries({ queryKey: ['onboarding'] });
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not start onboarding.'));
    } finally { setBusy(false); }
  };
  const view = (id: string) => { onClose(); void navigate({ to: '/employer/employee-onboarding/$id', params: { id } }); };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* the link is also shown on screen */ } };

  const existing = result?.alreadyInitiated ? result : p?.existing ? { id: p.existing.id, status: p.existing.status, referenceId: p.existing.referenceId } : null;

  return (
    <Modal
      open onClose={onClose} title="Confirm Hiring"
      footer={result && !result.alreadyInitiated ? (
        <><Btn v="outline" onClick={onClose}>Close</Btn><Btn v="primary" onClick={() => view(result.id)}>View onboarding</Btn></>
      ) : existing ? (
        <><Btn v="outline" onClick={onClose}>Close</Btn><Btn v="primary" onClick={() => view(existing.id)}>View onboarding</Btn></>
      ) : (
        <><Btn v="outline" onClick={onClose} disabled={busy}>Cancel</Btn><Btn v="primary" loading={busy} disabled={!p?.eligible} onClick={() => void confirm()}>Confirm &amp; Initiate Onboarding</Btn></>
      )}
    >
      {isLoading ? <LoadingState /> : loadError || !p ? <Alert v="error">{apiErrorMessage(loadError, 'Could not load the candidate.')}</Alert> : result && !result.alreadyInitiated ? (
        <div className="flex flex-col gap-4 text-sm">
          <Alert v="success"><b>{p.candidateName} is now marked as Hired.</b> Onboarding reference <b>{result.referenceId}</b> has been created.</Alert>
          {result.emailSent ? <Alert v="info">The invitation email was sent to {p.candidateEmail}.</Alert> : (
            <Alert v="warning">
              The invitation email could not be sent{result.emailError ? ` (${result.emailError})` : ''}. You can share this secure link with the candidate yourself, or resend the email later from the onboarding page.
              {result.inviteLink && (
                <div className="mt-2 flex items-center gap-2">
                  <input readOnly value={result.inviteLink} className="flex-1 min-w-0 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
                  <Btn v="outline" sz="sm" icon={<Copy size={13} />} onClick={() => void copy(result.inviteLink!)}>{copied ? 'Copied' : 'Copy'}</Btn>
                </div>
              )}
            </Alert>
          )}
        </div>
      ) : existing ? (
        <Alert v="info">Onboarding was already started for {p.candidateName}: <b>{STATUS_LABEL[existing.status]}</b> (reference {existing.referenceId}). No second invitation was sent.</Alert>
      ) : (
        <div className="flex flex-col gap-4">
          {error && <Alert v="error">{error}</Alert>}
          {!p.eligible && <Alert v="warning">Only shortlisted candidates (or those at interview or offer stage) can be hired.</Alert>}
          <p className="text-sm text-gray-600">Hiring marks the candidate as <b>Hired</b>, starts their onboarding and emails them a secure link to complete it.</p>
          <div className="grid sm:grid-cols-2 gap-4 rounded-2xl bg-gray-50 p-4">
            <Fact label="Candidate name" value={p.candidateName} /><Fact label="Candidate email" value={p.candidateEmail} />
            <Fact label="Position applied" value={p.position} /><Fact label="Company" value={p.companyName} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Engineering" />
            <Input label="Hiring manager" value={manager} onChange={(e) => setManager(e.target.value)} />
          </div>
        </div>
      )}
    </Modal>
  );
}
