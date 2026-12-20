// src/components/ui/recruitment/job-board-page.tsx
// The job board: filter sidebar with counts on the left, sortable result rows on the right.
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Bookmark, BookmarkCheck, Briefcase, Building2, ChevronDown, FileText, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import { Alert, Btn, EmptyState } from '@/components/ui/common';
import { useJobBoard } from '@/api/recruitment/useRecruitment';
import type { PublicJob } from '@/api/recruitment/recruitmentApi';
import { cn, timeAgo } from '@/lib/utils';
import { toast } from '@/store/toastStore';
import { type BoardMode, Frame, useApplyAction } from './job-board-pages';
import { EMPLOYMENT_LABEL, formatExperience, formatSalary, LEVEL_LABEL, Pagination, Skeleton, WORK_MODE_LABEL } from './recruitment-parts';

const PAGE_SIZE = 20;
const SORTS = [['relevance', 'Relevance'], ['date', 'Date posted'], ['salary', 'Salary: high to low']] as const;
const POSTED_LABEL: Record<string, string> = { '1': 'Last 24 hours', '3': 'Last 3 days', '7': 'Last 7 days', '15': 'Last 15 days', '30': 'Last 30 days' };

interface Filters {
  workMode: string[]; type: string[]; experience: string[]; department: string[]; cities: string[]; posted: string;
}
const NO_FILTERS: Filters = { workMode: [], type: [], experience: [], department: [], cities: [], posted: '' };

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/* ── Saved jobs (browser only; same storage the Saved Jobs page reads) ── */
const SAVED_KEY = 'talentai.savedJobs';
const readSaved = (): string[] => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]'); } catch { return []; } };
function useSavedJobs() {
  const [saved, setSaved] = useState<string[]>(readSaved);
  const toggleSaved = (id: string) => {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id];
    setSaved(next);
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { toast.info('Your browser blocked saving. The job was not saved.'); }
  };
  return { saved, toggleSaved };
}

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/* ── Filter sidebar ──────────────────────────────────────── */
function FacetGroup({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-gray-100 pt-4 mt-4 first:border-0 first:pt-0 first:mt-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center justify-between text-left cursor-pointer">
        <span className="font-display font-bold text-navy">{title}</span>
        <ChevronDown size={16} className={cn('text-gray-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="mt-3 space-y-2.5">{children}</div>}
    </div>
  );
}

function Check({ label, count, checked, onChange, type = 'checkbox', name }: { label: string; count: number; checked: boolean; onChange: () => void; type?: 'checkbox' | 'radio'; name?: string }) {
  return (
    <label className={cn('flex items-center gap-2.5 text-sm cursor-pointer', count === 0 && !checked && 'opacity-50')}>
      <input type={type} name={name} checked={checked} onChange={onChange} className="w-4 h-4 accent-[#1D9E75] cursor-pointer" />
      <span className="text-gray-700 flex-1 min-w-0 truncate">{label}</span>
      <span className="text-xs text-gray-400 tabular-nums">({count})</span>
    </label>
  );
}

function FilterSidebar({ filters, onChange, facets, onClear }: { filters: Filters; onChange: (f: Filters) => void; facets?: import('@/api/recruitment/recruitmentApi').JobFacets; onClear: () => void }) {
  const entries = (m: Record<string, number> | undefined, order?: string[]) => {
    const keys = order ?? Object.keys(m ?? {}).sort((a, b) => (m![b] ?? 0) - (m![a] ?? 0) || a.localeCompare(b));
    return keys.filter((k) => (m?.[k] ?? 0) > 0 || (order ? false : false)).map((k) => [k, m?.[k] ?? 0] as const);
  };
  // Keep selected options visible even when their count drops to zero.
  const withSelected = (list: (readonly [string, number])[], selected: string[]) => [...list, ...selected.filter((s) => !list.some(([k]) => k === s)).map((s) => [s, 0] as const)];
  const active = filters.workMode.length + filters.type.length + filters.experience.length + filters.department.length + filters.cities.length + (filters.posted ? 1 : 0);

  const group = (title: string, key: 'workMode' | 'type' | 'experience' | 'department' | 'cities', map: Record<string, number> | undefined, label: (k: string) => string, order?: string[]) => {
    const list = withSelected(entries(map, order), filters[key]);
    if (!list.length) return null;
    return (
      <FacetGroup title={title}>
        {list.map(([k, n]) => <Check key={k} label={label(k)} count={n} checked={filters[key].includes(k)} onChange={() => onChange({ ...filters, [key]: toggle(filters[key], k) })} />)}
      </FacetGroup>
    );
  };

  return (
    <div className="bg-white rounded-2xl shadow-card p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-lg font-bold text-navy">All Filters</h2>
        {active > 0 && <button onClick={onClear} className="text-xs font-semibold text-blue hover:underline cursor-pointer">Clear all ({active})</button>}
      </div>
      {group('Work mode', 'workMode', facets?.workMode, (k) => WORK_MODE_LABEL[k as keyof typeof WORK_MODE_LABEL] ?? k, ['ONSITE', 'HYBRID', 'REMOTE'])}
      {group('Experience', 'experience', facets?.experience, (k) => LEVEL_LABEL[k as keyof typeof LEVEL_LABEL] ?? k, ['ENTRY', 'JUNIOR', 'MID', 'SENIOR', 'LEAD'])}
      {group('Employment type', 'type', facets?.type, (k) => EMPLOYMENT_LABEL[k as keyof typeof EMPLOYMENT_LABEL] ?? k)}
      {group('Department', 'department', facets?.department, (k) => k)}
      {group('Location', 'cities', facets?.city, (k) => k)}
      <FacetGroup title="Freshness">
        {Object.keys(POSTED_LABEL).map((d) => (
          <Check key={d} type="radio" name="posted" label={POSTED_LABEL[d]} count={facets?.posted[d] ?? 0} checked={filters.posted === d} onChange={() => onChange({ ...filters, posted: filters.posted === d ? '' : d })} />
        ))}
        {filters.posted && <button onClick={() => onChange({ ...filters, posted: '' })} className="text-xs text-blue hover:underline cursor-pointer">Any time</button>}
      </FacetGroup>
    </div>
  );
}

/* ── Result row ──────────────────────────────────────────── */
function JobRow({ job, mode, saved, onSave }: { job: PublicJob; mode: BoardMode; saved: boolean; onSave: () => void }) {
  const navigate = useNavigate();
  const apply = useApplyAction(job.id);
  const open = () => navigate({ to: `${mode === 'public' ? '/jobs' : '/candidate/recruitment/jobs'}/${job.id}` as never });
  const where = job.location ?? (job.workMode === 'REMOTE' ? 'Remote' : 'Not specified');
  const showMode = job.workMode && !where.toLowerCase().includes(WORK_MODE_LABEL[job.workMode].toLowerCase());
  const skills = [...job.requiredSkills, ...job.preferredSkills].slice(0, 7);

  return (
    <article className="bg-white rounded-2xl shadow-card p-5 sm:p-6 hover:shadow-hover transition-shadow">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-bold text-navy leading-snug"><button onClick={open} className="text-left hover:text-green cursor-pointer">{job.title}</button></h3>
          <p className="text-sm font-semibold text-gray-600 mt-0.5 truncate">{job.companyName ?? 'Company'}{job.department ? <span className="font-normal text-gray-400"> · {job.department}</span> : null}</p>
        </div>
        <div className="w-14 h-14 rounded-xl border border-gray-100 bg-gray-50 text-navy flex items-center justify-center flex-shrink-0 overflow-hidden">
          {job.logoUrl ? <img src={job.logoUrl} alt="" className="w-full h-full object-cover" /> : <Building2 size={24} className="text-gray-400" />}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-gray-600">
        <span className="inline-flex items-center gap-1.5"><Briefcase size={15} className="text-gray-400" />{formatExperience(job.minExperience, job.maxExperience, job.experienceLevel)}</span>
        <span className="hidden sm:inline text-gray-200">|</span>
        <span className="inline-flex items-center gap-1.5 min-w-0"><MapPin size={15} className="text-gray-400 flex-shrink-0" /><span className="truncate">{where}{showMode ? ` · ${WORK_MODE_LABEL[job.workMode!]}` : ''}</span></span>
        <span className="hidden sm:inline text-gray-200">|</span>
        <span>{formatSalary(job)}</span>
        <span className="hidden sm:inline text-gray-200">|</span>
        <span>{EMPLOYMENT_LABEL[job.employmentType]}</span>
      </div>

      {job.summary && <p className="mt-3 flex items-start gap-2 text-sm text-gray-500 line-clamp-2"><FileText size={15} className="text-gray-400 mt-0.5 flex-shrink-0" />{job.summary}</p>}

      {skills.length > 0 && (
        <ul className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500" aria-label="Skills">
          {skills.map((s, i) => <li key={s} className="inline-flex items-center gap-2">{i > 0 && <span aria-hidden className="text-gray-300">•</span>}{s}</li>)}
        </ul>
      )}

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs text-gray-400">{timeAgo(job.publishedAt)}</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onSave} aria-pressed={saved} aria-label={saved ? 'Remove from saved jobs' : 'Save job'} className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-semibold cursor-pointer hover:bg-gray-50', saved ? 'text-green' : 'text-gray-600')}>
            {saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}{saved ? 'Saved' : 'Save'}
          </button>
          <Btn sz="sm" onClick={apply}>Apply Now</Btn>
        </div>
      </div>
    </article>
  );
}

function RowsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading jobs">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="bg-white rounded-2xl shadow-card p-6 space-y-3"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-4 w-1/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div>
      ))}
    </div>
  );
}

/* ── Page ────────────────────────────────────────────────── */
/** Starting values from the URL, e.g. when the home page search opens this screen. */
export interface JobBoardInitial { search?: string; location?: string; workMode?: string }

export function JobBoardPage({ mode, initial }: { mode: BoardMode; initial?: JobBoardInitial }) {
  const [search, setSearch] = useState(initial?.search ?? '');
  const [skills, setSkills] = useState('');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [filters, setFilters] = useState<Filters>(() => ({ ...NO_FILTERS, workMode: initial?.workMode ? [initial.workMode] : [] }));
  const [sort, setSort] = useState<string>('relevance');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { saved, toggleSaved } = useSavedJobs();
  const dSearch = useDebounced(search);
  const dSkills = useDebounced(skills);
  const dLocation = useDebounced(location);

  useEffect(() => setPage(1), [dSearch, dSkills, dLocation, filters, sort]);

  const params = useMemo(() => ({
    search: dSearch || undefined, skills: dSkills || undefined, location: dLocation || undefined,
    workMode: filters.workMode.join(',') || undefined, type: filters.type.join(',') || undefined, experience: filters.experience.join(',') || undefined,
    department: filters.department.join(',') || undefined, cities: filters.cities.join(',') || undefined, posted: filters.posted || undefined, sort, page, pageSize: PAGE_SIZE,
  }), [dSearch, dSkills, dLocation, filters, sort, page]);
  const board = useJobBoard(params);

  const anyFilter = !!(search || skills || location || filters.workMode.length || filters.type.length || filters.experience.length || filters.department.length || filters.cities.length || filters.posted);
  const clear = () => { setSearch(''); setSkills(''); setLocation(''); setFilters(NO_FILTERS); };
  const total = board.data?.total ?? 0;
  const from = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(total, page * PAGE_SIZE);

  const box = (value: string, set: (v: string) => void, placeholder: string, label: string, icon: ReactNode) => (
    <div className="relative flex-1 min-w-0">
      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">{icon}</span>
      <input value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} aria-label={label}
        className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-2.5 text-sm outline-none focus:border-green focus:ring-2 focus:ring-green/20" />
    </div>
  );

  const sidebar = <FilterSidebar filters={filters} onChange={setFilters} facets={board.data?.facets} onClear={() => setFilters(NO_FILTERS)} />;

  return (
    <Frame mode={mode} wide>
      <div className="mb-5">
        <h1 className="text-2xl font-display font-bold text-navy">Browse jobs</h1>
        <p className="text-sm text-gray-400 mt-0.5">Open positions with an AI interview as part of the process</p>
      </div>

      <div className="flex flex-col md:flex-row gap-3 mb-5">
        {box(search, setSearch, 'Job title, company or keyword', 'Search jobs', <Search size={16} />)}
        {box(skills, setSkills, 'Skills, e.g. React, Python', 'Search by skills', <Briefcase size={16} />)}
        {box(location, setLocation, 'Location', 'Filter by location', <MapPin size={16} />)}
      </div>

      <div className="lg:grid lg:grid-cols-[18rem_1fr] lg:gap-6 items-start">
        <aside className="hidden lg:block sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto" aria-label="Filters">{sidebar}</aside>

        <section aria-label="Job results" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <p className="text-sm font-semibold text-gray-700" aria-live="polite">
              {board.isLoading ? 'Loading jobs…' : total ? <>{from} – {to} of {total} <span className="text-navy">jobs</span></> : 'No jobs'}
            </p>
            <div className="flex items-center gap-2">
              <button onClick={() => setFiltersOpen(true)} className="lg:hidden inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-600 cursor-pointer"><SlidersHorizontal size={15} /> Filters</button>
              <label className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-500">
                Sort by:
                <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort jobs" className="font-semibold text-navy bg-transparent outline-none cursor-pointer">
                  {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            </div>
          </div>

          {board.isError && <Alert v="error">Could not load jobs. Please try again in a moment.</Alert>}
          {board.isLoading && <RowsSkeleton />}

          {board.data && board.data.items.length === 0 && (
            <div className="bg-white rounded-2xl shadow-card">
              <EmptyState icon={<Briefcase size={40} />} title={anyFilter ? 'No jobs match your filters' : 'No open positions right now'} body={anyFilter ? 'Try removing a filter or searching for something broader.' : 'New jobs appear here as soon as employers publish them.'} action={anyFilter ? <Btn v="outline" onClick={clear}>Clear all filters</Btn> : undefined} />
            </div>
          )}

          {board.data && board.data.items.length > 0 && (
            <div className={cn('space-y-4 transition-opacity', board.isFetching && 'opacity-70')}>
              {board.data.items.map((j) => <JobRow key={j.id} job={j} mode={mode} saved={saved.includes(j.id)} onSave={() => toggleSaved(j.id)} />)}
              <Pagination page={board.data.page} pageSize={board.data.pageSize} total={board.data.total} onPage={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
            </div>
          )}
        </section>
      </div>

      {filtersOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="absolute inset-0 bg-black/40" onClick={() => setFiltersOpen(false)} />
          <div className="relative ml-auto w-[88%] max-w-sm h-full bg-gray-50 overflow-y-auto p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="font-display font-bold text-navy">Filters</span>
              <button onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-gray-100 cursor-pointer"><X size={18} /></button>
            </div>
            {sidebar}
            <div className="sticky bottom-0 pt-3 bg-gray-50"><Btn block onClick={() => setFiltersOpen(false)}>Show {total} job{total === 1 ? '' : 's'}</Btn></div>
          </div>
        </div>
      )}
    </Frame>
  );
}
