// src/components/ui/candidate/settings-page.tsx
import { useEffect, useState } from 'react';
import { Alert, Input, LoadingState, ReadOnlyEmail, Seg, SettingsSection } from '@/components/ui/common';
import { CandidateShell } from '@/components/ui/layout';
import { apiErrorMessage, useProfile, useUpdatePreferences, useUpdateProfile, type ApiProfile } from '@/api/candidate/useCandidateQueries';

const EXPERIENCE: [string, string][] = [['Entry', 'entry'], ['Junior', 'junior'], ['Mid', 'mid'], ['Senior', 'senior'], ['Lead', 'lead']];
const COMMITMENT: [string, string][] = [['Full-time', 'full-time'], ['Part-time', 'part-time'], ['Contract', 'contract'], ['Freelance', 'freelance']];
const AVAILABILITY: [string, string][] = [['Immediate', 'immediate'], ['< 2 weeks', '2w'], ['1 month', '1m'], ['2+ months', '2m+']];

const accountOf = (p: ApiProfile) => ({ firstName: p.firstName ?? '', lastName: p.lastName ?? '', phone: p.phone ?? '' });
const roleOf = (p: ApiProfile) => ({ primaryRole: p.primaryRole ?? '', experience: p.experience ?? 'mid' });
const prefsOf = (p: ApiProfile) => ({
  commitment: String(p.preferences?.commitment ?? 'Full-time').toLowerCase(),
  minRate: String(p.preferences?.minRate ?? ''),
  preferredRate: String(p.preferences?.preferredRate ?? ''),
  timezone: p.preferences?.timezone ?? '',
  availability: p.preferences?.availability ?? 'immediate',
});
const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

export function CandidateSettingsPage() {
  const { data: p, isLoading, isError } = useProfile();
  const updateProfile = useUpdateProfile();
  const updatePrefs = useUpdatePreferences();

  const [account, setAccount] = useState<ReturnType<typeof accountOf> | null>(null);
  const [role, setRole] = useState<ReturnType<typeof roleOf> | null>(null);
  const [prefs, setPrefs] = useState<ReturnType<typeof prefsOf> | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, boolean>>({});

  // Fill the forms when the profile arrives, and again after each save from the refreshed profile.
  useEffect(() => {
    if (!p) return;
    setAccount(accountOf(p));
    setRole(roleOf(p));
    setPrefs(prefsOf(p));
  }, [p]);

  if (isLoading) return <CandidateShell><LoadingState msg="Loading settings…" /></CandidateShell>;
  if (isError || !p) return <CandidateShell><Alert v="error">Could not load your settings. Is the backend running?</Alert></CandidateShell>;
  if (!account || !role || !prefs) return <CandidateShell><LoadingState msg="Loading settings…" /></CandidateShell>;

  const run = (key: string, job: () => Promise<unknown>) => {
    setErrors((e) => ({ ...e, [key]: '' }));
    setSaved((s) => ({ ...s, [key]: false }));
    return job().then(() => setSaved((s) => ({ ...s, [key]: true }))).catch((e) => setErrors((x) => ({ ...x, [key]: apiErrorMessage(e) })));
  };

  return (
    <CandidateShell>
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-navy">Settings</h1>
        <p className="text-sm text-gray-400 mt-0.5">Manage your account details and work preferences</p>
      </div>

      <div className="flex flex-col gap-6 max-w-3xl">
        <SettingsSection
          title="Account" sub="Your name and contact details"
          dirty={!same(account, accountOf(p))} saving={updateProfile.isPending} error={errors.account} saved={saved.account}
          onSave={() => run('account', () => updateProfile.mutateAsync({ firstName: account.firstName.trim(), lastName: account.lastName.trim(), phone: account.phone.trim() }))}
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="First name" value={account.firstName} onChange={(e) => setAccount({ ...account, firstName: e.target.value })} />
            <Input label="Last name" value={account.lastName} onChange={(e) => setAccount({ ...account, lastName: e.target.value })} />
          </div>
          <ReadOnlyEmail email={p.email} />
          <Input label="Phone" type="tel" value={account.phone} onChange={(e) => setAccount({ ...account, phone: e.target.value })} />
        </SettingsSection>

        <SettingsSection
          title="Professional" sub="Shown to employers who view your profile"
          dirty={!same(role, roleOf(p))} saving={updateProfile.isPending} error={errors.role} saved={saved.role}
          onSave={() => run('role', () => updateProfile.mutateAsync({ primaryRole: role.primaryRole.trim(), experience: role.experience }))}
        >
          <Input label="Primary role" placeholder="e.g. Frontend Developer" value={role.primaryRole} onChange={(e) => setRole({ ...role, primaryRole: e.target.value })} />
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">Experience level</label>
            <Seg options={EXPERIENCE} value={role.experience} onChange={(v) => setRole({ ...role, experience: v })} />
          </div>
        </SettingsSection>

        <SettingsSection
          title="Work preferences" sub="We use these to match you with the right roles"
          dirty={!same(prefs, prefsOf(p))} saving={updatePrefs.isPending} error={errors.prefs} saved={saved.prefs}
          onSave={() => run('prefs', () => updatePrefs.mutateAsync({ ...prefs, minRate: Number(prefs.minRate) || 0, preferredRate: Number(prefs.preferredRate) || 0, timezone: prefs.timezone.trim() || 'UTC' }))}
        >
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">Commitment type</label>
            <Seg options={COMMITMENT} value={prefs.commitment} onChange={(v) => setPrefs({ ...prefs, commitment: v })} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Minimum rate ($/hr)" type="number" min={0} value={prefs.minRate} onChange={(e) => setPrefs({ ...prefs, minRate: e.target.value })} />
            <Input label="Preferred rate ($/hr)" type="number" min={0} value={prefs.preferredRate} onChange={(e) => setPrefs({ ...prefs, preferredRate: e.target.value })} />
          </div>
          <Input label="Timezone" value={prefs.timezone} onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })} />
          <div>
            <label className="text-sm font-semibold text-gray-700 block mb-2">Availability</label>
            <Seg options={AVAILABILITY} value={prefs.availability} onChange={(v) => setPrefs({ ...prefs, availability: v })} />
          </div>
        </SettingsSection>
      </div>
    </CandidateShell>
  );
}
