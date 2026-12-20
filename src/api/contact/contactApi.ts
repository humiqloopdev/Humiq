// src/api/contact/contactApi.ts
// Public contact form. Messages are emailed to the Humiq Loop inbox; nothing is stored.
import http from '@/lib/http';

export interface ContactMessage { email: string; subject: string; message: string }

export const sendContactMessage = async (body: ContactMessage) => (await http.post<{ sent: true }>('/contact', body)).data;
