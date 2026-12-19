import { MailMessage } from '../common/mail/mail.service';
import { esc } from './onboarding.util';

// Plain, table-free HTML that renders in every mail client. All text is escaped before it is placed in the page.
const wrap = (body: string) => `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2937;max-width:560px">${body}</div>`;
const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#1fa073;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;display:inline-block">${esc(label)}</a></p>` +
  `<p style="font-size:12px;color:#6b7280">If the button does not work, copy this address into your browser:<br>${esc(href)}</p>`;
const sign = (company: string) => `<p>Best Regards,<br>HR Team<br>${esc(company)}</p>`;

export function inviteEmail(to: string, firstName: string, company: string, link: string, expiresOn: string): MailMessage {
  const subject = `Congratulations! You Have Been Shortlisted for the Next Steps – ${company}`;
  const text = `Dear ${firstName},

Congratulations!

We are pleased to inform you that your profile has been shortlisted for the next steps in the recruitment process at ${company}.

We would like you to complete our employee onboarding information process to proceed further.

Please click the link below to access our onboarding platform and provide the required personal, family, employment and joining details.

Complete Your Onboarding:
${link}

Please ensure that you provide accurate information and upload the requested supporting documents.

Once you have submitted your information, our HR team will review the details and contact you regarding the next steps.

This link is valid until ${expiresOn}.

We look forward to welcoming you to ${company}.

Best Regards,
HR Team
${company}`;
  const html = wrap(
    `<p>Dear ${esc(firstName)},</p><p><b>Congratulations!</b></p>` +
      `<p>We are pleased to inform you that your profile has been shortlisted for the next steps in the recruitment process at ${esc(company)}.</p>` +
      `<p>We would like you to complete our employee onboarding information process to proceed further.</p>` +
      `<p>Please click the link below to access our onboarding platform and provide the required personal, family, employment and joining details.</p>` +
      button(link, 'Complete Your Onboarding') +
      `<p>Please ensure that you provide accurate information and upload the requested supporting documents.</p>` +
      `<p>Once you have submitted your information, our HR team will review the details and contact you regarding the next steps.</p>` +
      `<p style="font-size:13px;color:#6b7280">This link is valid until ${esc(expiresOn)}.</p>` +
      `<p>We look forward to welcoming you to ${esc(company)}.</p>` + sign(company),
  );
  return { to, subject, text, html };
}

export function submittedEmail(to: string, firstName: string, company: string, ref: string): MailMessage {
  const subject = `We have received your onboarding details – ${company}`;
  const text = `Dear ${firstName},\n\nThank you. We have received your onboarding details. Your submission reference is ${ref}.\n\nOur HR team will review them and contact you about the next steps.\n\nBest Regards,\nHR Team\n${company}`;
  const html = wrap(`<p>Dear ${esc(firstName)},</p><p>Thank you. We have received your onboarding details.</p><p>Your submission reference is <b>${esc(ref)}</b>.</p><p>Our HR team will review them and contact you about the next steps.</p>${sign(company)}`);
  return { to, subject, text, html };
}

export function hrSubmittedEmail(to: string, candidate: string, position: string, ref: string, resubmitted: boolean, link: string): MailMessage {
  const subject = `${resubmitted ? 'Onboarding resubmitted' : 'Onboarding submitted'}: ${candidate} (${position})`;
  const text = `${candidate} has ${resubmitted ? 'resubmitted' : 'submitted'} their onboarding details for ${position}.\nSubmission reference: ${ref}\n\nReview them here: ${link}`;
  const html = wrap(`<p><b>${esc(candidate)}</b> has ${resubmitted ? 'resubmitted' : 'submitted'} their onboarding details for ${esc(position)}.</p><p>Submission reference: <b>${esc(ref)}</b></p>${button(link, 'Review onboarding')}`);
  return { to, subject, text, html };
}

export function correctionsEmail(to: string, firstName: string, company: string, link: string, notes: string[]): MailMessage {
  const subject = `Action needed: please update your onboarding details – ${company}`;
  const list = notes.length ? notes.map((n) => `- ${n}`).join('\n') : '- Please review the sections marked by HR.';
  const text = `Dear ${firstName},\n\nOur HR team has reviewed your onboarding details and needs a few updates:\n\n${list}\n\nPlease use your onboarding link to update only the requested sections and submit again:\n${link}\n\nBest Regards,\nHR Team\n${company}`;
  const html = wrap(
    `<p>Dear ${esc(firstName)},</p><p>Our HR team has reviewed your onboarding details and needs a few updates:</p><ul>${(notes.length ? notes : ['Please review the sections marked by HR.']).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` +
      `<p>Please update only the requested sections and submit again.</p>${button(link, 'Update my onboarding')}${sign(company)}`,
  );
  return { to, subject, text, html };
}

export function approvedEmail(to: string, firstName: string, company: string, joiningDate: string): MailMessage {
  const subject = `Your onboarding is approved – ${company}`;
  const text = `Dear ${firstName},\n\nGreat news. Your onboarding details have been verified and approved.\n\nYour confirmed joining date is ${joiningDate}.\n\nWe look forward to welcoming you to ${company}.\n\nBest Regards,\nHR Team\n${company}`;
  const html = wrap(`<p>Dear ${esc(firstName)},</p><p><b>Great news.</b> Your onboarding details have been verified and approved.</p><p>Your confirmed joining date is <b>${esc(joiningDate)}</b>.</p><p>We look forward to welcoming you to ${esc(company)}.</p>${sign(company)}`);
  return { to, subject, text, html };
}

export function rejectedEmail(to: string, firstName: string, company: string, reason: string): MailMessage {
  const subject = `Update on your onboarding – ${company}`;
  const text = `Dear ${firstName},\n\nThank you for your time. After reviewing your onboarding details we are unable to proceed.\n\n${reason}\n\nBest Regards,\nHR Team\n${company}`;
  const html = wrap(`<p>Dear ${esc(firstName)},</p><p>Thank you for your time. After reviewing your onboarding details we are unable to proceed.</p><p>${esc(reason)}</p>${sign(company)}`);
  return { to, subject, text, html };
}
