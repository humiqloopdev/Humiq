// src/components/ui/landing/contact-page.tsx
// Public contact form. The message is emailed to the Humiq Loop inbox; the reply goes to the email the visitor gives.
import { FormEvent, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Alert, Btn, Card, Input, Textarea } from '@/components/ui/common';
import { sendContactMessage } from '@/api/contact/contactApi';
import { useAuthStore } from '@/store/authStore';
import { apiErrorMessage } from '@/lib/utils';
import { PageHero, PublicPage } from './public-page';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
interface Errors { email?: string; subject?: string; message?: string }

function validate(email: string, subject: string, message: string): Errors {
  const e: Errors = {};
  if (!EMAIL.test(email.trim())) e.email = 'Enter an email address we can reply to';
  if (subject.trim().length < 3) e.subject = 'Add a short subject (at least 3 characters)';
  if (message.trim().length < 10) e.message = 'Write a little more (at least 10 characters)';
  return e;
}

export function ContactPage() {
  const user = useAuthStore((s) => s.user);
  const [email, setEmail] = useState(user?.email ?? '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const errs = validate(email, subject, message);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSending(true);
    try {
      await sendContactMessage({ email: email.trim(), subject: subject.trim(), message: message.trim() });
      setSent(true);
      setSubject('');
      setMessage('');
    } catch (err) {
      setFormError(apiErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <PublicPage>
      <PageHero eyebrow="Contact" title="Contact the Humiq Loop team" body="Ask about the platform, pricing or a partnership. We reply to the email address you give us." />

      <section className="px-5 sm:px-8 pb-24">
        <div className="max-w-xl mx-auto">
          {sent ? (
            <Card className="text-center py-10">
              <CheckCircle2 size={40} className="text-green mx-auto mb-3" />
              <h2 className="font-display text-2xl font-bold text-navy">Thanks, your message is on its way</h2>
              <p className="text-gray-500 mt-2">We will reply to the email address you gave us.</p>
              <div className="mt-6"><Btn v="outline" onClick={() => setSent(false)}>Send another message</Btn></div>
            </Card>
          ) : (
            <form noValidate onSubmit={(e) => void submit(e)}>
              <Card className="space-y-5">
                {formError && <Alert v="error">{formError}</Alert>}
                <Input label="Your email *" type="email" autoComplete="email" value={email} error={errors.email} onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: undefined })); }} />
                <Input label="Subject *" value={subject} error={errors.subject} onChange={(e) => { setSubject(e.target.value); setErrors((x) => ({ ...x, subject: undefined })); }} />
                <Textarea label="Message *" rows={6} value={message} error={errors.message} onChange={(e) => { setMessage(e.target.value); setErrors((x) => ({ ...x, message: undefined })); }} />
                <Btn type="submit" block loading={sending}>Send message</Btn>
              </Card>
            </form>
          )}
        </div>
      </section>
    </PublicPage>
  );
}
