// src/components/ui/employer/settings-page.tsx
import { useEffect, useState } from 'react';
import { Alert, Badge, Input, LoadingState, ReadOnlyEmail, Seg, SettingsSection, Textarea } from '@/components/ui/common';
import { EmployerShell } from '@/components/ui/layout';
import { useAccount, useCompany, useSaveCompany, type ApiCompany } from '@/api/employer/useEmployerQueries';
import { apiErrorMessage } from '@/lib/utils';

const SIZES: [string, string][] = [['1–10', '1-10'], ['11–50', '11-50'], ['51–200', '51-200'], ['201–1000', '201-1000'], ['1000+', '1000+']];

const companyOf = (c: ApiCompany) => ({
  companyName: c.companyName ?? '', website: c.website ?? '', industry: c.industry ?? '',
  headquarters: c.headquarters ?? '', size: c.size ?? '', description: c.description ?? '',
});
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

export function EmployerSettingsPage() {
  const { data: c, isLoading, isError } = useCompany();
  const { data: account } = useAccount();
  const save = useSaveCompany();

  const [company, setCompany] = useState<ReturnType<typeof companyOf> | null>(null);
  const [billingEmail, setBillingEmail] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!c) return;
    setCompany(companyOf(c));
    setBillingEmail(c.billingEmail ?? '');
  }, [c]);

  if (isLoading) return <EmployerShell><LoadingState msg="Loading settings…" /></EmployerShell>;
  if (isError || !c) return <EmployerShell><Alert v="error">Could not load your settings. Is the backend running?</Alert></EmployerShell>;
  if (!company) return <EmployerShell><LoadingState msg="Loading settings…" /></EmployerShell>;

  const run = (key: string, job: () => Promise<unknown>) => {
    setErrors((e) => ({ ...e, [key]: '' }));
    setSaved((s) => ({ ...s, [key]: false }));
    return job().then(() => setSaved((s) => ({ ...s, [key]: true }))).catch((e) => setErrors((x) => ({ ...x, [key]: apiErrorMessage(e) })));
  };
  const set = (k: keyof typeof company) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setCompany({ ...company, [k]: e.target.value });

  return (
    <EmployerShell>
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-navy">Settings</h1>
        <p className="text-sm text-gray-400 mt-0.5">Manage your account and company profile</p>
      </div>

      <div className="flex flex-col gap-6 max-w-3xl">
        <SettingsSection
          title="Account" sub="The person who owns this employer account"
        >
          <Input label="Name" value={account?.fullName ?? ''} readOnly disabled />
          <ReadOnlyEmail email={account?.email ?? ''} />
          {account?.phone && <Input label="Phone" value={account.phone} readOnly disabled />}
        </SettingsSection>

        <SettingsSection
          title="Company profile" sub="Candidates see this when they view your interviews and jobs"
          dirty={!same(company, companyOf(c))} saving={save.isPending} error={errors.company} saved={saved.company}
          onSave={() => run('company', () => save.mutateAsync({ ...company }))}
        >
          <Input label="Company name" required value={company.companyName} onChange={set('companyName')} />
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Website" placeholder="https://" value={company.website} onChange={set('website')} />
            <Input label="Industry" value={company.industry} onChange={set('industry')} />
          </div>
          <Input label="Headquarters" value={company.headquarters} onChange={set('headquarters')} />
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">Company size</label>
            <Seg options={SIZES} value={company.size} onChange={(v) => setCompany({ ...company, size: v })} />
          </div>
          <Textarea label="Company description" rows={4} value={company.description} onChange={set('description')} />
        </SettingsSection>

        <SettingsSection
          title="Plan & billing" sub="Where invoices are sent"
          dirty={billingEmail.trim() !== (c.billingEmail ?? '')} saving={save.isPending} error={errors.billing} saved={saved.billing}
          onSave={() => run('billing', () => save.mutateAsync({ plan: c.plan ?? 'starter', billingEmail: billingEmail.trim() }))}
        >
          <div className="flex items-center gap-2 text-sm text-gray-600">
            Current plan <Badge v="green">{(c.plan ?? 'starter').toUpperCase()}</Badge>
            {c.trialEndsAt && <span className="text-xs text-gray-400">Trial ends {new Date(c.trialEndsAt).toLocaleDateString()}</span>}
          </div>
          <Input label="Billing email" type="email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} />
        </SettingsSection>
      </div>
    </EmployerShell>
  );
}
