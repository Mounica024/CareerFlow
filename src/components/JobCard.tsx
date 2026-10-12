import { Bookmark, BookmarkCheck, ExternalLink, MapPin, Building2, Clock, DollarSign, Calendar, ClipboardCheck, Loader2, Globe } from 'lucide-react';
import type { Job, JobMatchResult, SourceType } from '@/types';
import { MatchBadge, EmploymentTypeBadge, WorkArrangementBadge, ExperienceLevelBadge } from '@/components/Badges';
import { normalizeCompany, formatJobDate, cleanDescription, formatRelativeDate, getApplyUrl, getSourceUrl, isValidUrl } from '@/lib/jobUtils';

const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  government: 'Government / Public',
  company_careers: 'Employer Direct',
  recognized_platform: 'Recognized Platform',
  job_aggregator: 'Job Aggregator',
  unverified: 'Unverified / Unknown',
};

const SOURCE_TYPE_ICONS: Record<SourceType, typeof Globe> = {
  government: Globe,
  company_careers: Globe,
  recognized_platform: Globe,
  job_aggregator: Globe,
  unverified: Globe,
};

function SourceBadge({ job }: { job: Job }) {
  const sourceType: SourceType = job.source_type || 'unverified';
  const label = SOURCE_TYPE_LABELS[sourceType];
  const Icon = SOURCE_TYPE_ICONS[sourceType];
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-400" title={`Source: ${job.job_source} — ${label}`}>
      <Icon className="h-3 w-3" />
      {label} · {job.job_source}
    </span>
  );
}

export function JobCard({
  job,
  match,
  isSaved,
  isTracked = false,
  tracking = false,
  onSave,
  onRemove,
  onTrack,
  onView,
  showMatch = true,
}: {
  job: Job;
  match?: JobMatchResult | null;
  isSaved?: boolean;
  isTracked?: boolean;
  tracking?: boolean;
  onSave?: () => void;
  onRemove?: () => void;
  onTrack?: () => void;
  onView?: () => void;
  showMatch?: boolean;
}) {
  const applyUrl = getApplyUrl(job);
  const sourceUrl = getSourceUrl(job);
  const description = cleanDescription(job.description);

  return (
    <div className="card p-5 transition-all hover:shadow-md animate-slide-up">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 border border-slate-200">
            {job.company_logo ? (
              <img src={job.company_logo} alt={job.company} className="h-full w-full rounded-lg object-cover" />
            ) : (
              <Building2 className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 truncate">{job.title}</h3>
            <p className="text-sm text-slate-500 truncate">{normalizeCompany(job.company)}</p>
          </div>
        </div>
        {onSave && !isSaved && (
          <button onClick={onSave} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors" title="Save job">
            <Bookmark className="h-5 w-5" />
          </button>
        )}
        {onRemove && isSaved && (
          <button onClick={onRemove} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 transition-colors" title="Remove from saved">
            <BookmarkCheck className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <EmploymentTypeBadge type={job.employment_type} />
        <WorkArrangementBadge arrangement={job.work_arrangement} />
        <ExperienceLevelBadge level={job.experience_level} />
        {job.location && (
          <span className="badge bg-slate-100 text-slate-600">
            <MapPin className="h-3 w-3" /> {job.location}
          </span>
        )}
        {job.salary_range && (
          <span className="badge bg-slate-100 text-slate-600">
            <DollarSign className="h-3 w-3" /> {job.salary_range}
          </span>
        )}
        {formatRelativeDate(job.posted_at) && (
          <span className="badge bg-slate-50 text-slate-400">
            <Calendar className="h-3 w-3" /> {formatRelativeDate(job.posted_at)}
          </span>
        )}
      </div>

      {description && (
        <p className="mt-3 text-sm text-slate-600 line-clamp-2">{description}</p>
      )}

      {job.skills.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {job.skills.slice(0, 6).map((skill) => (
            <span key={skill} className="rounded-md bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-500 border border-slate-200">
              {skill}
            </span>
          ))}
          {job.skills.length > 6 && (
            <span className="text-xs text-slate-400">+{job.skills.length - 6} more</span>
          )}
        </div>
      )}

      {showMatch && match && (
        <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-3">
          <div className="flex items-center justify-between gap-2">
            <MatchBadge status={match.status} percentage={match.match_percentage} />
            {match.match_percentage !== null && (
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${
                    match.status === 'strong_match'
                      ? 'bg-emerald-500'
                      : match.status === 'partial_match'
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${match.match_percentage}%` }}
                />
              </div>
            )}
          </div>
          {match.matching_skills.length > 0 && (
            <div className="mt-2.5">
              <p className="text-xs font-medium text-emerald-700">
                Matching skills: {match.matching_skills.join(', ')}
              </p>
            </div>
          )}
          {match.missing_skills.length > 0 && (
            <div className="mt-1">
              <p className="text-xs font-medium text-rose-700">
                Skills to improve: {match.missing_skills.join(', ')}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
          <SourceBadge job={job} />
          {formatJobDate(job.application_deadline) && (
            <span className="flex items-center gap-1 shrink-0">
              <Clock className="h-3 w-3" />
              {formatJobDate(job.application_deadline)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onTrack && (
            isTracked ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 border border-slate-200">
                <ClipboardCheck className="h-3.5 w-3.5" /> Tracked
              </span>
            ) : (
              <button
                onClick={onTrack}
                disabled={tracking}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 transition-all hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 disabled:pointer-events-none"
              >
                {tracking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ClipboardCheck className="h-3.5 w-3.5" />}
                {tracking ? 'Tracking…' : 'Track'}
              </button>
            )
          )}
          {onView && (
            <button
              onClick={onView}
              className="btn-primary text-xs px-3 py-1.5"
            >
              View Details
            </button>
          )}
          {applyUrl && !onView && (
            <a
              href={applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary text-xs px-3 py-1.5"
            >
              Apply Now <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
