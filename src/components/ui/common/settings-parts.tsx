// Small building blocks shared by the candidate and employer Settings pages.
import { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Card } from './card';
import { Alert } from './feedback';
import { Btn } from './button';

export const FIELD_BOX = 'w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-800 outline-none focus:border-green focus:ring-2 focus:ring-green/20';

export function SettingsSection({ title, sub, children, onSave, saving, dirty, error, saved }: {
  title: string; sub: string; children: ReactNode;
  /** Omit onSave for a read-only section: no Save button is shown. */
  onSave?: () => void; saving?: boolean; dirty?: boolean; error?: string; saved?: boolean;
}) {
  return (
    <Card>
      <h2 className="font-display text-lg font-bold text-navy">{title}</h2>
      <p className="text-sm text-gray-400 mt-0.5 mb-5">{sub}</p>
      {error && <div className="mb-4"><Alert v="error">{error}</Alert></div>}
      <div className="flex flex-col gap-4">{children}</div>
      {onSave && (
        <div className="flex items-center justify-end gap-3 mt-6 border-t border-gray-100 pt-4">
          {saved && !dirty && <span className="text-xs font-semibold text-green">Saved</span>}
          <Btn v="primary" sz="sm" loading={saving} disabled={!dirty} onClick={onSave}>Save changes</Btn>
        </div>
      )}
    </Card>
  );
}

/** The sign-in email, shown but never editable. */
export function ReadOnlyEmail({ email }: { email: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="settings-email" className="text-sm font-semibold text-gray-700">Email</label>
      <div className="relative">
        <input id="settings-email" value={email} readOnly disabled className={`${FIELD_BOX} bg-gray-50 text-gray-500 cursor-not-allowed pr-10`} />
        <Lock size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400" />
      </div>
      <span className="text-xs text-gray-400">Your email is your sign-in and cannot be changed.</span>
    </div>
  );
}
