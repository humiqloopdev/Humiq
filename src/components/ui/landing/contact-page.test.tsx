// src/components/ui/landing/contact-page.test.tsx
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const navigate = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/components/ui/layout', () => ({ PublicNav: () => <nav data-testid="nav" /> }));

const sendContactMessage = vi.fn();
vi.mock('@/api/contact/contactApi', () => ({ sendContactMessage: (b: unknown) => sendContactMessage(b) }));

import { ContactPage } from './contact-page';

const fill = async (email: string, subject: string, message: string) => {
  await userEvent.type(screen.getByLabelText(/Your email/), email);
  await userEvent.type(screen.getByLabelText(/Subject/), subject);
  await userEvent.type(screen.getByLabelText(/Message/), message);
};

beforeEach(() => { sendContactMessage.mockReset(); sendContactMessage.mockImplementation(async () => ({ sent: true })); });

describe('ContactPage', () => {
  it('has the email, subject and message fields', () => {
    render(<ContactPage />);
    expect(screen.getByLabelText(/Your email/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Subject/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Message/)).toBeInTheDocument();
  });

  it('NEGATIVE: an empty form shows what to fix and sends nothing', async () => {
    render(<ContactPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(screen.getByText('Enter an email address we can reply to')).toBeInTheDocument();
    expect(screen.getByText('Add a short subject (at least 3 characters)')).toBeInTheDocument();
    expect(screen.getByText('Write a little more (at least 10 characters)')).toBeInTheDocument();
    expect(sendContactMessage).not.toHaveBeenCalled();
  });

  it('a valid message is sent with trimmed fields and the visitor sees the confirmation', async () => {
    sendContactMessage.mockResolvedValue({ sent: true });
    render(<ContactPage />);
    await fill('  visitor@example.com ', ' Pricing question ', 'Could you tell me more about the Pro plan?');
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getByText('Thanks, your message is on its way')).toBeInTheDocument());
    expect(sendContactMessage).toHaveBeenCalledWith({ email: 'visitor@example.com', subject: 'Pricing question', message: 'Could you tell me more about the Pro plan?' });
  });

  it('NEGATIVE: when delivery fails the visitor sees the reason and the form stays filled', async () => {
    // The shape the API client gives for a server error (see apiErrorMessage)
    sendContactMessage.mockImplementation(async () => { throw { response: { data: { message: 'Email service is not configured.' } } }; });
    render(<ContactPage />);
    await fill('visitor@example.com', 'Pricing question', 'Could you tell me more about the Pro plan?');
    await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect(await screen.findByText('Email service is not configured.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Subject/)).toHaveValue('Pricing question');
  });
});
