// src/components/ui/landing/public-footer.tsx
// Site footer for every public page: the main sections of the website, plus sign in and sign up.
// Plain links (not router links) so it also works inside the landing page tests and matches the header.

const YEAR = new Date().getFullYear();

const COLUMNS = [
  {
    title: 'Platform',
    links: [
      { label: 'Browse jobs', href: '/jobs' },
      { label: 'For employers', href: '/employers' },
      { label: 'For candidates', href: '/candidates' },
      { label: 'Pricing', href: '/employers#pricing' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About us', href: '/about' },
      { label: 'How it works', href: '/how-it-works' },
      { label: 'Blog', href: '/blog' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    title: 'Get started',
    links: [
      { label: 'Log in', href: '/login' },
      { label: 'Create an account', href: '/signup' },
    ],
  },
];

export function PublicFooter() {
  return (
    <footer className="bg-navy-dk text-white/70 px-5 sm:px-8 pt-14 pb-8">
      <div className="max-w-6xl mx-auto grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_repeat(3,1fr)]">
        <div>
          <span className="inline-block rounded-lg bg-white px-3 py-1.5">
            <img src="/logo.png" alt="Humiq Loop - AI Interview Platform" className="h-8 w-auto" />
          </span>
          <p className="mt-4 max-w-xs text-sm leading-relaxed">AI-powered hiring and interview assessment. Employers, candidates and structured evaluation in one connected platform.</p>
          <p className="mt-3 text-sm font-semibold text-green">Connecting Talent. Enabling Smarter Hiring.</p>
        </div>

        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">{c.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {c.links.map((l) => (
                <li key={l.label}><a href={l.href} className="hover:text-white transition-colors">{l.label}</a></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="max-w-6xl mx-auto mt-12 pt-6 border-t border-white/10 text-xs">
        <span>© {YEAR} Humiq Loop. All rights reserved.</span>
      </div>
    </footer>
  );
}
