// src/components/ui/landing/public-page.tsx
// Shared frame for the informational public pages (About, How it works, For candidates, Blog): header, content, footer.
import type { ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { PublicNav } from '@/components/ui/layout';
import { cn } from '@/lib/utils';
import { PublicFooter } from './public-footer';

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white flex flex-col">
      <PublicNav />
      <main className="flex-1 pt-16">{children}</main>
      <PublicFooter />
    </div>
  );
}

export function PageHero({ eyebrow, title, body, children }: { eyebrow: string; title: string; body?: string; children?: ReactNode }) {
  return (
    <section className="px-5 sm:px-8 pt-16 sm:pt-20 pb-14 text-center">
      <p className="text-green font-bold text-sm uppercase tracking-wider">{eyebrow}</p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold text-navy leading-tight max-w-3xl mx-auto">{title}</h1>
      {body && <p className="mt-4 text-lg text-gray-500 max-w-2xl mx-auto">{body}</p>}
      {children && <div className="mt-8 flex flex-wrap gap-3 justify-center">{children}</div>}
    </section>
  );
}

export function Section({ id, title, body, tone = 'white', children }: { id?: string; title?: string; body?: string; tone?: 'white' | 'gray'; children: ReactNode }) {
  return (
    <section id={id} className={cn('scroll-mt-20 py-16 px-5 sm:px-8', tone === 'gray' ? 'bg-gray-50' : 'bg-white')}>
      <div className="max-w-5xl mx-auto">
        {title && <h2 className="font-display text-3xl font-extrabold text-navy">{title}</h2>}
        {body && <p className="mt-3 text-gray-500 max-w-2xl leading-relaxed">{body}</p>}
        <div className={cn(title && 'mt-10')}>{children}</div>
      </div>
    </section>
  );
}

/** A closing call to action row, used at the bottom of each information page. */
export function CtaBand({ title, body, primary, secondary }: {
  title: string; body: string;
  primary: { label: string; to: string; search?: Record<string, string> };
  secondary?: { label: string; to: string };
}) {
  const navigate = useNavigate();
  const go = (to: string, search?: Record<string, string>) => navigate({ to: to as never, search: search as never });
  return (
    <section className="px-5 sm:px-8 py-20 bg-gradient-to-br from-navy to-green-dk text-white text-center">
      <h2 className="font-display text-3xl sm:text-4xl font-extrabold">{title}</h2>
      <p className="mt-3 text-white/75 max-w-xl mx-auto">{body}</p>
      <div className="mt-8 flex flex-wrap gap-3 justify-center">
        <button type="button" onClick={() => go(primary.to, primary.search)} className="rounded-full bg-white text-navy font-bold px-7 py-3.5 hover:bg-green-xlt transition-colors cursor-pointer">{primary.label}</button>
        {secondary && <button type="button" onClick={() => go(secondary.to)} className="rounded-full border border-white/60 text-white font-bold px-7 py-3.5 hover:bg-white/10 transition-colors cursor-pointer">{secondary.label}</button>}
      </div>
    </section>
  );
}
