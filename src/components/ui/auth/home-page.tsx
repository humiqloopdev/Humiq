// src/components/ui/auth/home-page.tsx
// Public home page: a search-first front page. Searching, or picking a popular search, opens the jobs screen.
import { FormEvent, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { Btn } from '@/components/ui/common';
import { PublicNav } from '@/components/ui/layout';
import { PublicFooter } from '@/components/ui/landing/public-footer';
import { usePopularJobs } from '@/api/recruitment/useRecruitment';

type WorkMode = 'ONSITE' | 'HYBRID' | 'REMOTE';
interface JobsSearch { search?: string; location?: string; workMode?: WorkMode }

export function HomePage() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [place, setPlace] = useState('');
  const popular = usePopularJobs();
  const total = popular.data?.total ?? 0;
  const tags = popular.data?.titles ?? [];

  const openJobs = (search: JobsSearch) => navigate({ to: '/jobs', search });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = term.trim() || undefined;
    const where = place.trim();
    // Typing "Remote" in the location box means remote jobs, not a city called Remote.
    if (where.toLowerCase() === 'remote') openJobs({ search: q, workMode: 'REMOTE' });
    else openJobs({ search: q, location: where || undefined });
  };

  return (
    <div className="min-h-screen bg-white">
      <PublicNav />
      <div className="pt-16">
        <section className="px-5 sm:px-8 pt-16 sm:pt-24 pb-14 text-center">
          <h1 className="font-display text-4xl sm:text-6xl font-extrabold text-navy">Find Your Next Job</h1>
          <p className="mt-3 text-lg sm:text-xl font-semibold text-green-dk">And let our AI interview you for it.</p>

          <form role="search" onSubmit={submit} className="mt-10 mx-auto max-w-4xl flex flex-col md:flex-row md:items-center gap-2 md:gap-0 rounded-3xl md:rounded-full border border-gray-200 bg-white shadow-card p-2 md:pl-6 text-left">
            <label className="flex flex-1 items-center gap-3 min-w-0 px-3 md:px-0">
              <Search size={20} className="text-gray-400 shrink-0" aria-hidden />
              <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Job title, keywords or company" aria-label="Job title, keywords or company"
                className="w-full min-w-0 bg-transparent outline-none py-3 text-navy placeholder:text-gray-400" />
            </label>
            <span className="hidden md:block w-px h-8 bg-gray-200 mx-5" aria-hidden />
            <label className="flex flex-1 items-center gap-3 min-w-0 px-3 md:px-0">
              <MapPin size={20} className="text-gray-400 shrink-0" aria-hidden />
              <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder={'City, state or "Remote"'} aria-label="City, state or Remote"
                className="w-full min-w-0 bg-transparent outline-none py-3 text-navy placeholder:text-gray-400" />
            </label>
            <button type="submit" className="rounded-full bg-green hover:bg-green-dk text-white font-bold text-base px-10 py-3.5 transition-colors cursor-pointer">Search</button>
          </form>

          {/* Tags come from the database: the most common open job titles, with how many are posted */}
          {tags.length > 0 && (
            <>
              <p className="mt-8 text-sm text-gray-400">Popular searches</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2.5">
                {tags.map((t) => (
                  <button key={t.title} type="button" onClick={() => openJobs({ search: t.title })} title={`${t.count} open ${t.count === 1 ? 'job' : 'jobs'}: ${t.title}`}
                    className="inline-flex max-w-full items-center rounded-full border border-gray-200 bg-white px-5 py-2 text-sm font-medium text-gray-700 hover:border-green hover:text-green transition-colors cursor-pointer">
                    <span className="min-w-0 max-w-[15rem] truncate">{t.title}</span>
                    <span className="ml-2 shrink-0 rounded-full bg-green-xlt px-2 py-0.5 text-xs font-bold text-green-dk tabular-nums">{t.count}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Jobs are not listed here; the link opens the jobs screen */}
          {total > 0 && (
            <button type="button" onClick={() => openJobs({})}
              className="mt-8 inline-flex items-center gap-2 text-base font-semibold text-navy hover:text-green transition-colors cursor-pointer">
              View {total} open {total === 1 ? 'job' : 'jobs'} <ArrowRight size={18} />
            </button>
          )}
        </section>

        {/* Employers: the pitch lives on its own page */}
        <section className="px-5 sm:px-8 py-20 bg-navy text-white text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold">Hiring? Meet every candidate with an AI interviewer.</h2>
          <p className="mt-3 text-white/75 max-w-xl mx-auto">Publish a job, let candidates apply and interview with AI, then review scored reports in one workspace.</p>
          <div className="mt-8 flex gap-3 justify-center flex-wrap">
            <Btn v="primary" sz="xl" onClick={() => navigate({ to: '/employers' })}>For employers <ArrowRight size={18} /></Btn>
            <Btn v="outline" sz="xl" className="!border-white/60 !text-white !bg-white/10 hover:!bg-white hover:!text-navy" onClick={() => navigate({ to: '/employers', hash: 'pricing' })}>See pricing</Btn>
          </div>
        </section>

        <PublicFooter />
      </div>
    </div>
  );
}
