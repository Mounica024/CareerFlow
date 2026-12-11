import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, ExternalLink, Trash2, Clock, ChevronRight, AlertCircle, Bell, StickyNote, ShieldCheck, User as UserIcon } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/context/ProfileContext';
import { applicationsService, APPLICATION_STATUSES, STATUS_LABELS, STATUS_COLORS } from '@/services/applicationsService';
import { matchingEngine } from '@/services/matchingEngine';
import { JobDetailsModal } from '@/components/JobDetailsModal';
import { PageHeader, EmptyState, LoadingSpinner } from '@/components/Common';
import { Modal } from '@/components/Modal';
import type { Application, ApplicationStatus, ApplicationEvent, Job, JobMatchResult } from '@/types';

export function ApplicationsPage() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedApp, setSelectedApp] = useState<Application | null>(null);
  const [events, setEvents] = useState<ApplicationEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [view, setView] = useState<'board' | 'list'>('board');
  const [jobDetailsJob, setJobDetailsJob] = useState<Job | null>(null);
  const [jobDetailsMatch, setJobDetailsMatch] = useState<JobMatchResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [reminderAt, setReminderAt] = useState('');
  const [reminderNote, setReminderNote] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsSaved, setDetailsSaved] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const apps = await applicationsService.list(user.id);
      setApplications(apps);
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Could not load your applications: ${err.message}`
          : 'Could not load your applications. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusChange = async (appId: string, status: ApplicationStatus, source: 'user' | 'employer_verified' = 'user') => {
    setActionError(null);
    try {
      await applicationsService.updateStatus(appId, status, source);
      await load();
      if (selectedApp?.id === appId) {
        setSelectedApp((prev) => prev ? { ...prev, status, status_source: source } : null);
      }
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `Could not update the status: ${err.message}`
          : 'Could not update the status. Please try again.'
      );
    }
  };

  const handleDelete = async (appId: string) => {
    if (!window.confirm('Remove this application and its timeline? This cannot be undone.')) return;
    setActionError(null);
    try {
      await applicationsService.remove(appId);
      setApplications((prev) => prev.filter((a) => a.id !== appId));
      setSelectedApp(null);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `Could not remove the application: ${err.message}`
          : 'Could not remove the application. Please try again.'
      );
    }
  };

  const openDetail = async (app: Application) => {
    setSelectedApp(app);
    setNotes(app.notes || '');
    setReminderAt(app.reminder_at ? new Date(app.reminder_at).toISOString().slice(0, 16) : '');
    setReminderNote(app.reminder_note || '');
    setDetailsSaved(false);
    setActionError(null);
    setEventsLoading(true);
    try {
      const evts = await applicationsService.getEvents(app.id);
      setEvents(evts);
    } catch (err) {
      setEvents([]);
      setActionError(
        err instanceof Error ? `Could not load the timeline: ${err.message}` : 'Could not load the timeline.'
      );
    } finally {
      setEventsLoading(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!selectedApp) return;
    setSavingDetails(true);
    setActionError(null);
    setDetailsSaved(false);
    try {
      const updated = await applicationsService.updateDetails(selectedApp.id, {
        notes,
        reminder_at: reminderAt ? new Date(reminderAt).toISOString() : null,
        reminder_note: reminderNote,
      });
      setSelectedApp((prev) => (prev ? { ...prev, ...updated } : null));
      setApplications((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
      setDetailsSaved(true);
      setTimeout(() => setDetailsSaved(false), 3000);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `Could not save notes and reminders: ${err.message}`
          : 'Could not save notes and reminders. Please try again.'
      );
    } finally {
      setSavingDetails(false);
    }
  };

  const openJobDetails = (app: Application) => {
    const job = app.job_data as unknown as Job;
    const match = profile ? matchingEngine.calculateMatch(profile, job) : null;
    setJobDetailsMatch(match);
    setJobDetailsJob(job);
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="animate-fade-in">
        <PageHeader title="Applications" subtitle="Track every application stage." />
        <div className="flex flex-col items-center justify-center rounded-xl border border-error-200 bg-error-50 px-6 py-12 text-center">
          <AlertCircle className="h-10 w-10 text-error-500" />
          <h3 className="mt-4 text-base font-semibold text-slate-900">Could not load your applications</h3>
          <p className="mt-1.5 max-w-sm text-sm text-slate-500">{loadError}</p>
          <button onClick={load} className="btn-primary mt-5">Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Applications"
        subtitle={`${applications.length} application${applications.length !== 1 ? 's' : ''} tracked`}
        action={
          applications.length > 0 && (
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button onClick={() => setView('board')} className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all ${view === 'board' ? 'bg-brand-50 text-brand-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}>Board</button>
              <button onClick={() => setView('list')} className={`rounded-md px-3 py-1.5 text-sm font-medium transition-all ${view === 'list' ? 'bg-brand-50 text-brand-900 font-semibold' : 'text-slate-600 hover:text-slate-900'}`}>List</button>
            </div>
          )
        }
      />

      {actionError && (
        <div className="mb-4 flex items-start gap-2 rounded-lg bg-error-50 border border-error-200 px-3 py-2.5 text-sm text-error-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {applications.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="No applications tracked yet"
          description="When you apply to a job, track it here to follow every stage from applied to offer."
          action={<Link to="/app/jobs" className="btn-primary">Find jobs</Link>}
        />
      ) : view === 'board' ? (
        <div className="overflow-x-auto">
          <div className="flex gap-4 min-w-max pb-4">
            {APPLICATION_STATUSES.map((status) => {
              const apps = applications.filter((a) => a.status === status);
              return (
                <div key={status} className="w-72 shrink-0">
                  <div className="flex items-center justify-between mb-3">
                    <span className={`badge ${STATUS_COLORS[status]}`}>{STATUS_LABELS[status]}</span>
                    <span className="text-xs text-slate-400">{apps.length}</span>
                  </div>
                  <div className="space-y-2 min-h-32">
                    {apps.map((app) => (
                      <button
                        key={app.id}
                        onClick={() => openDetail(app)}
                        className="card w-full p-3 text-left transition-all hover:shadow-md hover:border-brand-200"
                      >
                        <p className="font-medium text-sm text-slate-900 truncate">{app.job_data.title}</p>
                        <p className="text-xs text-slate-500 truncate">{app.job_data.company}</p>
                        {app.applied_at && (
                          <p className="mt-2 text-xs text-slate-400 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Applied {new Date(app.applied_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                          </p>
                        )}
                        {app.reminder_at && new Date(app.reminder_at).getTime() > Date.now() && (
                          <p className="mt-1 text-xs text-amber-600 flex items-center gap-1">
                            <Bell className="h-3 w-3" />
                            Reminder {new Date(app.reminder_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {applications.map((app) => (
            <button
              key={app.id}
              onClick={() => openDetail(app)}
              className="card flex w-full items-center justify-between p-4 text-left transition-all hover:shadow-md hover:border-brand-200"
            >
              <div className="min-w-0">
                <p className="font-medium text-slate-900 truncate">{app.job_data.title}</p>
                <p className="text-sm text-slate-500 truncate">{app.job_data.company}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={`badge ${STATUS_COLORS[app.status]}`}>{STATUS_LABELS[app.status]}</span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Detail modal */}
      <Modal
        open={!!selectedApp}
        onClose={() => setSelectedApp(null)}
        title="Application Details"
        maxWidth="max-w-2xl"
      >
        {selectedApp && (
          <div className="space-y-5">
            {/* Job info */}
            <div>
              <h3 className="font-semibold text-slate-900">{selectedApp.job_data.title}</h3>
              <p className="text-sm text-slate-500">{selectedApp.job_data.company}</p>
              <button
                onClick={() => openJobDetails(selectedApp)}
                className="mt-2 text-sm text-brand-700 hover:text-brand-900 font-medium"
              >
                View full job details
              </button>
              {selectedApp.job_data.application_url && (
                <a
                  href={selectedApp.job_data.application_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 ml-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700 font-medium"
                >
                  <ExternalLink className="h-4 w-4" /> Open application page
                </a>
              )}
            </div>

            {/* Status selector */}
            <div>
              <label className="label-field">Application status</label>
              <div className="flex flex-wrap gap-2">
                {APPLICATION_STATUSES.map((status) => (
                  <button
                    key={status}
                    onClick={() => handleStatusChange(selectedApp.id, status)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                      selectedApp.status === status
                        ? STATUS_COLORS[status] + ' border-transparent ring-2 ring-brand-100'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {STATUS_LABELS[status]}
                  </button>
                ))}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                {selectedApp.status_source === 'employer_verified' ? (
                  <><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Current status confirmed by employer update</>
                ) : (
                  <><UserIcon className="h-3.5 w-3.5" /> Current status last updated by you</>
                )}
              </p>
              {selectedApp.status_source === 'user' && (
                <button
                  type="button"
                  onClick={() => handleStatusChange(selectedApp.id, selectedApp.status, 'employer_verified')}
                  className="mt-1.5 text-xs font-medium text-brand-700 hover:text-brand-900"
                >
                  Mark current status as employer-confirmed
                </button>
              )}
            </div>

            {/* Notes & reminder */}
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <StickyNote className="h-4 w-4" /> Notes
              </h4>
              <textarea
                className="input-field"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Recruiter call went well — follow up next week"
              />
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Bell className="h-4 w-4" /> Reminder
              </h4>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="datetime-local"
                  className="input-field"
                  value={reminderAt}
                  onChange={(e) => setReminderAt(e.target.value)}
                />
                <input
                  className="input-field"
                  value={reminderNote}
                  onChange={(e) => setReminderNote(e.target.value)}
                  placeholder="What is the reminder about?"
                />
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={handleSaveDetails} disabled={savingDetails} className="btn-primary text-xs">
                  {savingDetails ? 'Saving…' : 'Save notes & reminder'}
                </button>
                {detailsSaved && <span className="text-xs font-medium text-emerald-600">Saved</span>}
              </div>
              {selectedApp.reminder_at && (
                <p className="text-xs text-slate-500">
                  Reminder set for {new Date(selectedApp.reminder_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  {selectedApp.reminder_note ? ` — ${selectedApp.reminder_note}` : ''}
                </p>
              )}
            </div>

            {/* Timeline */}
            <div>
              <h4 className="text-sm font-semibold text-slate-900 mb-3">Timeline</h4>
              {eventsLoading ? (
                <LoadingSpinner size="sm" />
              ) : events.length > 0 ? (
                <div className="space-y-3">
                  {events.map((event, i) => (
                    <div key={event.id} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <div className={`h-2.5 w-2.5 rounded-full ${i === 0 ? 'bg-brand-900' : 'bg-slate-300'}`} />
                        {i < events.length - 1 && <div className="w-px flex-1 bg-slate-200" />}
                      </div>
                      <div className="pb-3">
                        <p className="text-sm font-medium text-slate-900">{event.title}</p>
                        {event.description && <p className="text-xs text-slate-500">{event.description}</p>}
                        <p className="text-xs text-slate-400 mt-0.5">
                          {new Date(event.occurred_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No timeline events yet.</p>
              )}
            </div>

            {/* Delete */}
            <div className="border-t border-slate-200 pt-4">
              <button onClick={() => handleDelete(selectedApp.id)} className="btn-danger text-xs">
                <Trash2 className="h-3.5 w-3.5" /> Remove application
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Job Details Modal */}
      <JobDetailsModal
        job={jobDetailsJob}
        match={jobDetailsMatch}
        isTracked={jobDetailsJob ? applications.some((a) => a.job_id === jobDetailsJob.id && a.status !== 'saved') : false}
        onClose={() => setJobDetailsJob(null)}
      />
    </div>
  );
}
