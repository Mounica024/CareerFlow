import { useState, useEffect, useCallback, useMemo } from 'react';
import { Search, SlidersHorizontal, Zap, Plug, Info, AlertCircle, MapPin, ChevronDown, Loader2, Building2, CheckCircle2, Sparkles, FilterX } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/context/ProfileContext';
import { jobProvider } from '@/services/jobProvider';
import { matchingEngine } from '@/services/matchingEngine';
import { applicationsService } from '@/services/applicationsService';
import { JobCard } from '@/components/JobCard';
import { JobDetailsModal } from '@/components/JobDetailsModal';
import { PageHeader, EmptyState, LoadingSpinner } from '@/components/Common';
import type { Job, JobSearchFilters, EmploymentType, ExperienceLevel, WorkArrangement, JobSearchResult, JobMatchResult, SourceType } from '@/types';

type QuickFilter = 'recommended' | 'fresher' | 'entry_level' | 'internship' | 'full_time' | 'remote';

const QUICK_FILTERS: { key: QuickFilter; label: string }[] = [
  { key: 'recommended', label: 'Recommended for You' },
  { key: 'fresher', label: 'Fresher' },
  { key: 'entry_level', label: 'Entry Level' },
  { key: 'internship', label: 'Internship' },
  { key: 'full_time', label: 'Full Time' },
  { key: 'remote', label: 'Remote' },
];

export function FindJobsPage() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searched, setSearched] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [trackedIds, setTrackedIds] = useState<Set<string>>(new Set());
  const [trackingJobId, setTrackingJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [company, setCompany] = useState('');
  const [activeQuickFilter, setActiveQuickFilter] = useState<QuickFilter | null>(null);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<JobMatchResult | null>(null);

  const [filters, setFilters] = useState<JobSearchFilters>({
    query: '',
    employment_type: undefined,
    experience_level: undefined,
    location: '',
    work_arrangement: undefined,
    skills: [],
    sort: 'relevance',
    page: 1,
    results_per_page: 10,
  });

  const loadSavedIds = useCallback(async () => {
    if (!user) return;
    try {
      const apps = await applicationsService.list(user.id);
      setSavedIds(new Set(apps.filter((a) => a.status === 'saved').map((a) => a.job_id)));
      setTrackedIds(new Set(apps.map((a) => a.job_id)));
    } catch (err) {
      console.error('Could not load your saved and tracked jobs:', err);
    }
  }, [user]);

  useEffect(() => {
    loadSavedIds();
  }, [loadSavedIds]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const buildSearchQuery = () => {
    const query = filters.query || '';
    const companyTrim = company.trim();
    if (companyTrim && query.trim()) {
      return `${query.trim()} ${companyTrim}`;
    }
    if (companyTrim) {
      return companyTrim;
    }
    return query.trim();
  };

  const applyQuickFilter = (qf: QuickFilter): JobSearchFilters => {
    const base = { ...filters };
    switch (qf) {
      case 'fresher':
      case 'entry_level':
        base.experience_level = 'entry_level';
        base.employment_type = undefined;
        base.work_arrangement = undefined;
        break;
      case 'internship':
        base.employment_type = 'internship';
        base.experience_level = undefined;
        break;
      case 'full_time':
        base.employment_type = 'full_time';
        base.experience_level = undefined;
        break;
      case 'remote':
        base.work_arrangement = 'remote';
        base.employment_type = undefined;
        base.experience_level = undefined;
        break;
      case 'recommended':
        base.sort = 'best_match';
        break;
    }
    return base;
  };

  const handleQuickFilter = (qf: QuickFilter) => {
    if (activeQuickFilter === qf) {
      setActiveQuickFilter(null);
      setFilters((prev) => ({ ...prev, employment_type: undefined, experience_level: undefined, work_arrangement: undefined, sort: 'relevance' }));
    } else {
      setActiveQuickFilter(qf);
      setFilters(applyQuickFilter(qf));
    }
  };

  const handleSearch = async (resetPage = true, overridePage?: number) => {
    const searchPage = overridePage ?? (resetPage ? 1 : page);
    if (resetPage) {
      setPage(1);
    }
    setLoading(true);
    setError(null);
    setSearched(true);
    setNotConfigured(false);

    try {
      const combinedQuery = buildSearchQuery();
      const searchFilters = activeQuickFilter === 'recommended' && profile
        ? { ...applyQuickFilter('recommended'), query: combinedQuery, page: searchPage, results_per_page: 10 }
        : { ...filters, query: combinedQuery, page: searchPage, results_per_page: 10 };
      const result: JobSearchResult = await jobProvider.search(searchFilters);

      if (result.configured === false) {
        setNotConfigured(true);
        setJobs([]);
        setHasMore(false);
        setTotal(0);
      } else if (result.error) {
        setError(result.error);
        setJobs([]);
        setHasMore(false);
        setTotal(0);
      } else {
        setJobs((prevJobs) => {
          if (resetPage) return result.jobs;
          const existingIds = new Set(prevJobs.map((j) => j.id));
          const fresh = result.jobs.filter((j) => !existingIds.has(j.id));
          return [...prevJobs, ...fresh];
        });
        setHasMore(result.has_more);
        setTotal(result.total);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Something went wrong while searching: ${err.message}`
          : 'Something went wrong while searching. Please try again.'
      );
      if (resetPage) setJobs([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setPage(nextPage);
    setLoadingMore(true);
    await handleSearch(false, nextPage);
  };

  const handleSave = async (job: Job) => {
    if (!user || !profile) return;
    try {
      await applicationsService.create(user.id, job, 'saved');
      setSavedIds((prev) => new Set(prev).add(job.id));
    } catch {
      setToast({ msg: 'Failed to save job. Please try again.', type: 'error' });
    }
  };

  const handleRemove = async (jobId: string) => {
    if (!user) return;
    try {
      const apps = await applicationsService.list(user.id);
      const app = apps.find((a) => a.job_id === jobId);
      if (app) {
        await applicationsService.remove(app.id);
      }
      setSavedIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    } catch {
      setToast({ msg: 'Failed to remove saved job.', type: 'error' });
    }
  };

  const handleTrack = async (job: Job) => {
    if (!user) {
      setToast({ msg: 'You must be signed in to track a job.', type: 'error' });
      return;
    }
    if (trackedIds.has(job.id) || trackingJobId) return;
    setTrackingJobId(job.id);
    try {
      const application = await applicationsService.create(user.id, job, 'applied');
      if (application.status !== 'applied') {
        await applicationsService.updateStatus(application.id, 'applied');
      }
      setTrackedIds((prev) => new Set(prev).add(job.id));
      setToast({ msg: 'Application tracked successfully. Please confirm you have submitted it on the application page.', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to track job.';
      setToast({ msg, type: 'error' });
    } finally {
      setTrackingJobId(null);
    }
  };

  const openJobDetails = (job: Job) => {
    const match = profile ? matchingEngine.calculateMatch(profile, job) : null;
    setSelectedMatch(match);
    setSelectedJob(job);
  };

  // Compute match for each job and sort by best match when recommended filter is active
  const jobMatches = useMemo(() => {
    if (!profile) return new Map<string, JobMatchResult | null>();
    const map = new Map<string, JobMatchResult | null>();
    for (const job of jobs) {
      map.set(job.id, matchingEngine.calculateMatch(profile, job));
    }
    return map;
  }, [jobs, profile]);

  // Client-side post-filter for experience_level and work_arrangement as a safety net
  // (the edge function also filters, but the heuristic-derived values may differ)
  const filteredJobs = useMemo(() => {
    let result = jobs;
    if (filters.experience_level) {
      result = result.filter((j) => j.experience_level === filters.experience_level);
    }
    if (filters.work_arrangement) {
      result = result.filter((j) => j.work_arrangement === filters.work_arrangement);
    }
    return result;
  }, [jobs, filters.experience_level, filters.work_arrangement]);

  const sortedJobs = useMemo(() => {
    const activeSort = activeQuickFilter === 'recommended' ? 'best_match' : filters.sort;
    const arr = [...filteredJobs];

    if (activeSort === 'best_match' && profile) {
      return arr.sort((a, b) => {
        const ma = jobMatches.get(a.id);
        const mb = jobMatches.get(b.id);
        const pa = ma?.match_percentage ?? -1;
        const pb = mb?.match_percentage ?? -1;
        return pb - pa;
      });
    }
    if (activeSort === 'latest') {
      return arr.sort((a, b) => {
        const da = a.posted_at ? new Date(a.posted_at).getTime() : 0;
        const db = b.posted_at ? new Date(b.posted_at).getTime() : 0;
        return db - da;
      });
    }
    if (activeSort === 'deadline') {
      return arr.sort((a, b) => {
        const da = a.application_deadline ? new Date(a.application_deadline).getTime() : Infinity;
        const db = b.application_deadline ? new Date(b.application_deadline).getTime() : Infinity;
        return da - db;
      });
    }
    return arr;
  }, [filteredJobs, filters.sort, activeQuickFilter, profile, jobMatches]);

  const hasProfile = profile && (profile.skills.length > 0 || profile.programming_languages.length > 0);
  const hasStrongMatches = sortedJobs.some((j) => {
    const m = jobMatches.get(j.id);
    return m && (m.status === 'strong_match' || (m.match_percentage !== null && m.match_percentage >= 50));
  });

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Find Jobs"
        subtitle="Search real job opportunities and check your eligibility."
      />

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-lg px-4 py-3 shadow-lg border animate-slide-up ${
          toast.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-error-50 border-error-200 text-error-800'
        }`}>
          {toast.type === 'success' ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
          <span className="text-sm font-medium">{toast.msg}</span>
        </div>
      )}

      {/* Provider status banner */}
      {notConfigured ? (
        <div className="card mb-6 border-amber-200 bg-amber-50/50 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
              <Plug className="h-5 w-5" />
            </div>
            <div>
              <p className="font-medium text-slate-900">Job search isn't connected yet</p>
              <p className="mt-0.5 text-sm text-slate-600">
                Job search providers need API credentials to be configured. CareerFlow never shows fake or fabricated job listings.
              </p>
            </div>
          </div>
        </div>
      ) : (
        !searched && (
          <div className="card mb-6 border-brand-200 bg-brand-50/50 p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-900">
                <Search className="h-5 w-5" />
              </div>
              <div>
                <p className="font-medium text-slate-900">Real job search</p>
                <p className="mt-0.5 text-sm text-slate-600">
                  Search across real job listings from multiple sources. Results include legitimate application links — CareerFlow never fabricates jobs.
                </p>
              </div>
            </div>
          </div>
        )
      )}

      {/* Primary search */}
      <div className="card p-5 mb-6">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filters.query || ''}
              onChange={(e) => setFilters({ ...filters, query: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Enter job title or keyword (e.g. Software Engineer)"
              className="input-field pl-11 text-base"
            />
          </div>
          <button onClick={() => handleSearch()} disabled={loading} className="btn-primary sm:px-8">
            {loading ? <LoadingSpinner size="sm" /> : <><Search className="h-4 w-4" /> Search Jobs</>}
          </button>
        </div>

        {/* Quick filter chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK_FILTERS.map((qf) => (
            <button
              key={qf.key}
              onClick={() => handleQuickFilter(qf.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                activeQuickFilter === qf.key
                  ? 'border-brand-300 bg-brand-50 text-brand-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {qf.key === 'recommended' && <Sparkles className="h-3 w-3" />}
              {qf.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => setShowFilters(!showFilters)}
          className="mt-3 text-sm font-medium text-brand-700 hover:text-brand-900 transition-colors flex items-center gap-1.5"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {showFilters ? 'Hide filters' : 'Refine your search (optional)'}
        </button>

        {showFilters && (
          <div className="mt-4 border-t border-slate-200 pt-4 animate-slide-up">
            <p className="mb-3 text-xs font-medium text-slate-400 uppercase tracking-wide">Optional filters</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="label-field">
                  <span className="inline-flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-slate-400" /> Company</span>
                </label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder="e.g. TCS, Infosys, Amazon"
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-field">
                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-slate-400" /> Location</span>
                </label>
                <input
                  type="text"
                  value={filters.location || ''}
                  onChange={(e) => setFilters({ ...filters, location: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder="e.g. Bangalore, India"
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-field">Employment type</label>
                <select
                  className="input-field"
                  value={filters.employment_type || ''}
                  onChange={(e) => setFilters({ ...filters, employment_type: (e.target.value || undefined) as EmploymentType | undefined })}
                >
                  <option value="">Any</option>
                  <option value="full_time">Full-time</option>
                  <option value="part_time">Part-time</option>
                  <option value="internship">Internship</option>
                  <option value="contract">Contract</option>
                </select>
              </div>
              <div>
                <label className="label-field">Experience level</label>
                <select
                  className="input-field"
                  value={filters.experience_level || ''}
                  onChange={(e) => setFilters({ ...filters, experience_level: (e.target.value || undefined) as ExperienceLevel | undefined })}
                >
                  <option value="">Any</option>
                  <option value="entry_level">Entry Level</option>
                  <option value="junior">Junior</option>
                  <option value="mid">Mid-level</option>
                  <option value="senior">Senior</option>
                  <option value="lead">Lead</option>
                </select>
              </div>
              <div>
                <label className="label-field">Work arrangement</label>
                <select
                  className="input-field"
                  value={filters.work_arrangement || ''}
                  onChange={(e) => setFilters({ ...filters, work_arrangement: (e.target.value || undefined) as WorkArrangement | undefined })}
                >
                  <option value="">Any</option>
                  <option value="remote">Remote</option>
                  <option value="on_site">On-site</option>
                  <option value="hybrid">Hybrid</option>
                </select>
              </div>
              <div>
                <label className="label-field">Sort by</label>
                <select
                  className="input-field"
                  value={filters.sort || 'relevance'}
                  onChange={(e) => setFilters({ ...filters, sort: (e.target.value) as JobSearchFilters['sort'] })}
                >
                  <option value="relevance">Relevance</option>
                  <option value="best_match">Best Match</option>
                  <option value="latest">Most Recent</option>
                  <option value="deadline">Deadline</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Profile warning */}
      {hasProfile === false && (
        <div className="card mb-6 border-amber-200 bg-amber-50/50 p-4">
          <div className="flex items-start gap-3">
            <Info className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              Add skills and programming languages to your profile to get match scores on job listings.
            </p>
          </div>
        </div>
      )}

      {/* Error state */}
      {error && !loading && (
        <div className="card mb-6 border-error-200 bg-error-50/50 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-error-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-slate-900">Search error</p>
              <p className="mt-0.5 text-sm text-slate-600">{error}</p>
              <button onClick={() => handleSearch()} className="mt-2 btn-secondary text-xs">Try again</button>
            </div>
          </div>
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <LoadingSpinner size="lg" />
        </div>
      ) : searched ? (
        <>
          {sortedJobs.length > 0 && (
            <p className="mb-4 text-sm text-slate-500">
              {sortedJobs.length} {sortedJobs.length === 1 ? 'job' : 'jobs'} found
              {((activeQuickFilter === 'recommended') || filters.sort === 'best_match') && ' — sorted by best match'}
            </p>
          )}
          {sortedJobs.length > 0 ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {sortedJobs.map((job) => {
                  const match = jobMatches.get(job.id) ?? null;
                  return (
                    <JobCard
                      key={job.id}
                      job={job}
                      match={match}
                      isSaved={savedIds.has(job.id)}
                      isTracked={trackedIds.has(job.id)}
                      tracking={trackingJobId === job.id}
                      onSave={() => handleSave(job)}
                      onRemove={() => handleRemove(job.id)}
                      onTrack={() => handleTrack(job)}
                      onView={() => openJobDetails(job)}
                    />
                  );
                })}
              </div>
              {hasMore && (
                <div className="mt-6 flex justify-center">
                  <button
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="btn-secondary"
                  >
                    {loadingMore ? (
                      <><Loader2 className="h-4 w-4 animate-spin" /> Loading more…</>
                    ) : (
                      <>Load more <ChevronDown className="h-4 w-4" /></>
                    )}
                  </button>
                </div>
              )}
            </>
          ) : !error && !notConfigured ? (
            <EmptyState
              icon={<Search className="h-6 w-6" />}
              title="No jobs found"
              description={company.trim()
                ? `No jobs found for this company. Try a different company name or keyword.`
                : "No jobs matched your search. Try adjusting your search terms, location, or filters."}
            />
          ) : null}

          {/* No strong matches state */}
          {searched && sortedJobs.length > 0 && !hasStrongMatches && (activeQuickFilter === 'recommended' || filters.sort === 'best_match') && profile && (
            <div className="card mt-6 border-amber-200 bg-amber-50/50 p-5">
              <div className="flex items-start gap-3">
                <FilterX className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-slate-900">No strong matches right now</p>
                  <p className="mt-1 text-sm text-slate-600">
                    None of the current results are a strong match for your profile. Try these options:
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button onClick={() => handleQuickFilter('entry_level')} className="btn-secondary text-xs">View Entry-Level Jobs</button>
                    <button onClick={() => handleQuickFilter('internship')} className="btn-secondary text-xs">View Internships</button>
                    <button onClick={() => setFilters({ ...filters, location: '' })} className="btn-secondary text-xs">Expand Location</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          icon={<Zap className="h-6 w-6" />}
          title="Start your job search"
          description="Enter the job you want. CareerFlow will find real opportunities from different companies and locations."
        />
      )}

      {/* Job Details Modal */}
      <JobDetailsModal
        job={selectedJob}
        match={selectedMatch}
        isSaved={selectedJob ? savedIds.has(selectedJob.id) : false}
        isTracked={selectedJob ? trackedIds.has(selectedJob.id) : false}
        tracking={selectedJob ? trackingJobId === selectedJob.id : false}
        onSave={() => selectedJob && handleSave(selectedJob)}
        onRemove={() => {
          if (selectedJob) {
            handleRemove(selectedJob.id);
          }
        }}
        onTrack={() => selectedJob && handleTrack(selectedJob)}
        onClose={() => setSelectedJob(null)}
      />
    </div>
  );
}
