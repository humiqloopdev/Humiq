// Builds the interview invitation email. The wording is fixed by the product spec.

export interface InviteEmailInput {
  name: string;
  company: string;
  interviewTitle: string;
  url: string;
}

export interface InviteEmail {
  subject: string;
  text: string;
  html: string;
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildInviteEmail({ name, company, interviewTitle, url }: InviteEmailInput): InviteEmail {
  const n = oneLine(name);
  const c = oneLine(company);
  const t = oneLine(interviewTitle);

  // The subject is the interview title alone (the company is named in the greeting and the sign-off).
  // Line breaks are stripped so a title can never inject mail headers.
  const subject = t || 'Interview invitation';

  const text = [
    `Welcome ${n},`,
    '',
    `Greetings from ${c}!`,
    '',
    `You have been invited to attend the interview for ${t}.`,
    '',
    'Please use the following link to attend your interview:',
    url,
    '',
    'Please complete your interview using the above link.',
    '',
    'Best regards,',
    c,
  ].join('\n');

  const html = [
    `<p>Welcome ${esc(n)},</p>`,
    `<p>Greetings from ${esc(c)}!</p>`,
    `<p>You have been invited to attend the interview for ${esc(t)}.</p>`,
    '<p>Please use the following link to attend your interview:<br>',
    `<a href="${esc(url)}">${esc(url)}</a></p>`,
    '<p>Please complete your interview using the above link.</p>',
    `<p>Best regards,<br>${esc(c)}</p>`,
  ].join('\n');

  return { subject, text, html };
}
