// src/components/ui/onboarding/invite-landing.tsx
// Where the emailed link lands. The token is read from the page address, sent to the API in a request body,
// and exchanged for a short-lived session once the candidate acknowledges.
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { CheckCircle2, Clock, FileText, Link2Off, Lock, MailCheck } from 'lucide-react';
import { Alert, Btn, Card, LoadingState } from '@/components/ui/common';
import { apiErrorMessage } from '@/lib/utils';
import { CandidateOnboardingAPI, STATUS_LABEL, inviteToken, onboardingSession, type InviteLookup } from '@/api/onboarding/onboardingApi';
import { OnbPublicLayout } from './onboarding-wizard';

export function InviteLanding({ token }: { token: string }) {
  const navigate = useNavigate();
  const [info, setInfo] = useState<InviteLookup | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');

  useEffect(() => {
    inviteToken.set(token);
    CandidateOnboardingAPI.lookup(token).then(setInfo).catch((e) => setError(apiErrorMessage(e, 'We could not check your link. Please try again.')));
  }, [token]);

  const proceed = async () => {
    setBusy(true); setError('');
    try {
      const { sessionToken } = await CandidateOnboardingAPI.acknowledge(token);
      onboardingSession.set(sessionToken);
      await navigate({ to: '/employee-onboarding/form' });
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not continue. Please try again.'));
      setBusy(false);
    }
  };
  const requestLink = async () => {
    setBusy(true); setError('');
    try { setSent((await CandidateOnboardingAPI.requestLink(token)).message); } catch (e) { setError(apiErrorMessage(e, 'Could not request a new link.')); } finally { setBusy(false); }
  };

  const company = info && 'companyName' in info ? info.companyName : undefined;
  let body;
  if (!info) body = error ? <Alert v="error">{error}</Alert> : <LoadingState msg="Checking your invitation…" />;
  else if (info.state === 'valid') {
    body = (
      <>
        <div className="text-center">
          <div className="mx-auto mb-4 w-14 h-14 rounded-full bg-green-xlt text-green flex items-center justify-center"><MailCheck size={28} /></div>
          <h1 className="font-display text-3xl font-extrabold text-navy">Welcome to {info.companyName}</h1>
          <p className="mt-3 text-gray-600"><b>Congratulations{info.firstName ? `, ${info.firstName}` : ''}!</b> You have been shortlisted for the next steps{info.position ? ` for the ${info.position} role` : ''}.</p>
          <p className="mt-1 text-gray-500">We are excited to continue your journey with us.</p>
        </div>
        <div className="mt-6 rounded-2xl bg-gray-50 border border-gray-100 p-5 text-sm text-gray-600">
          <p className="mb-3">To proceed, please acknowledge the invitation and complete your onboarding information. It has seven short steps:</p>
          <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
            {['Personal information', 'Family details', 'Address information', 'Experience details', 'Document upload', 'Joining details', 'Review & submit'].map((s, i) => (
              <li key={s} className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-navy text-white text-[11px] font-bold flex items-center justify-center">{i + 1}</span>{s}</li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-gray-500">
            <span className="flex items-center gap-1.5"><Clock size={14} /> About {info.estimatedMinutes} minutes</span>
            <span className="flex items-center gap-1.5"><FileText size={14} /> Keep your experience certificate and last six payslips ready</span>
            <span className="flex items-center gap-1.5"><CheckCircle2 size={14} /> You can save a draft and come back later</span>
          </div>
        </div>
        <p className="mt-4 flex items-start gap-2 text-xs text-gray-400"><Lock size={13} className="mt-0.5 shrink-0" /> Your information is used only for your onboarding, stored securely, and visible only to authorised HR staff.</p>
        {error && <div className="mt-4"><Alert v="error">{error}</Alert></div>}
        <div className="mt-6"><Btn v="primary" sz="lg" block loading={busy} onClick={() => void proceed()}>Acknowledge &amp; Continue</Btn></div>
      </>
    );
  } else {
    const closed = info.state === 'closed';
    body = (
      <div className="text-center">
        <div className="mx-auto mb-4 w-14 h-14 rounded-full bg-amber-lt text-amber flex items-center justify-center"><Link2Off size={26} /></div>
        <h1 className="font-display text-2xl font-extrabold text-navy">
          {info.state === 'expired' ? 'This invitation link has expired' : info.state === 'replaced' ? 'A newer link was sent to you' : closed ? (info.status === 'APPROVED' ? 'Your onboarding is approved' : info.status === 'REJECTED' ? 'This onboarding is closed' : 'Your details are with HR') : 'This link is not valid'}
        </h1>
        <p className="mt-3 text-sm text-gray-500">
          {info.state === 'expired' && 'For your security, invitation links expire after a while. You can request a new one below.'}
          {info.state === 'replaced' && 'This link was replaced by a newer one. Check your email for the latest message, or request a new link below.'}
          {closed && (info.status === 'APPROVED' ? `Welcome to ${info.companyName}! Your details have been verified and the HR team will be in touch about your joining.` : `Current status: ${STATUS_LABEL[info.status]}. If you think this is a mistake, please contact the HR team.`)}
          {info.state === 'invalid' && 'Please check that you copied the whole link from your email. If it still does not work, contact the HR team that invited you.'}
        </p>
        {sent && <div className="mt-4"><Alert v="success">{sent}</Alert></div>}
        {error && <div className="mt-4"><Alert v="error">{error}</Alert></div>}
        {(info.state === 'expired' || info.state === 'replaced') && !sent && <div className="mt-6"><Btn v="primary" loading={busy} onClick={() => void requestLink()}>Email me a new link</Btn></div>}
      </div>
    );
  }

  return <OnbPublicLayout company={company}><Card className="max-w-2xl mx-auto">{body}</Card></OnbPublicLayout>;
}
