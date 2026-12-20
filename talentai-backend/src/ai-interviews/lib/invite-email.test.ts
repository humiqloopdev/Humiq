import { describe, expect, it } from 'vitest';
import { buildInviteEmail } from './invite-email';

const input = { name: 'Asha Rao', company: 'ABC Technologies', interviewTitle: 'Frontend Developer Interview', url: 'https://app.example.test/i/invite/abc123' };

describe('buildInviteEmail', () => {
  it('uses the interview title alone as the subject, without the company name', () => {
    const { subject } = buildInviteEmail(input);
    expect(subject).toBe('Frontend Developer Interview');
    expect(subject).not.toContain('ABC Technologies');
  });

  it('names the company in the greeting and under "Best regards,"', () => {
    const { text, html } = buildInviteEmail(input);
    expect(text).toContain('Greetings from ABC Technologies!');
    const lines = text.trimEnd().split(/\r?\n/);
    expect(lines.slice(-2)).toEqual(['Best regards,', 'ABC Technologies']);
    expect(html).toContain('Best regards,<br>ABC Technologies');
  });

  it('falls back to a generic subject when the title is empty', () => {
    expect(buildInviteEmail({ ...input, interviewTitle: '  ' }).subject).toBe('Interview invitation');
  });

  it('builds the body exactly as specified', () => {
    expect(buildInviteEmail(input).text).toBe([
      'Welcome Asha Rao,',
      '',
      'Greetings from ABC Technologies!',
      '',
      'You have been invited to attend the interview for Frontend Developer Interview.',
      '',
      'Please use the following link to attend your interview:',
      'https://app.example.test/i/invite/abc123',
      '',
      'Please complete your interview using the above link.',
      '',
      'Best regards,',
      'ABC Technologies',
    ].join('\n'));
  });

  it('puts the link in the HTML version as an anchor', () => {
    expect(buildInviteEmail(input).html).toContain('<a href="https://app.example.test/i/invite/abc123">https://app.example.test/i/invite/abc123</a>');
  });

  it('escapes HTML in names and titles', () => {
    const html = buildInviteEmail({ ...input, name: '<script>x</script>', interviewTitle: 'A & B "Test"' }).html;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B &quot;Test&quot;');
  });

  it('cannot inject extra mail headers through the title or company', () => {
    const { subject } = buildInviteEmail({ ...input, interviewTitle: 'Dev\r\nBcc: evil@x.com', company: 'Co\nSubject: hacked' });
    expect(subject).not.toMatch(/[\r\n]/);
  });
});
