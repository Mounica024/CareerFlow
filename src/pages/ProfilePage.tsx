import { useState } from 'react';
import { User, Upload, FileText, Trash2, AlertCircle, Loader2, CheckCircle2 } from 'lucide-react';
import { useProfile } from '@/context/ProfileContext';
import { profileService } from '@/services/profileService';
import { resumeService } from '@/services/resumeService';
import { PageHeader, LoadingSpinner } from '@/components/Common';
import { ProfileSetupModal } from '@/components/ProfileSetupModal';
import { ResumeUploadModal } from '@/components/ResumeUploadModal';

export function ProfilePage() {
  const { profile, loading, update, refresh } = useProfile();
  const [editing, setEditing] = useState(false);
  const [replacingResume, setReplacingResume] = useState(false);
  const [resumeAction, setResumeAction] = useState<'idle' | 'working'>('idle');
  const [resumeError, setResumeError] = useState<string | null>(null);

  if (loading || !profile) {
    return (
      <div className="flex h-64 items-center justify-center">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const skillTags = [...(profile.skills || []), ...(profile.programming_languages || [])];
  const completion = profileService.calculateCompletion(profile);

  const handleDeleteResume = async () => {
    if (!window.confirm('Delete your resume? Your profile details will be kept.')) return;
    setResumeAction('working');
    setResumeError(null);
    try {
      if (profile.resume_url) {
        await resumeService.deleteFile(profile.id, profile.resume_url);
      }
      await update({
        resume_url: '',
        resume_file_name: '',
        resume_file_size: null,
        resume_parsed_at: null,
        resume_parse_status: 'none',
        resume_parse_error: '',
      });
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Could not delete your resume. Please try again.');
    } finally {
      setResumeAction('idle');
    }
  };

  const handleViewResume = async () => {
    setResumeError(null);
    if (!profile.resume_url) return;
    try {
      const url = await resumeService.createSignedUrl(profile.id, profile.resume_url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Could not open your resume. Please try again.');
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="My Profile"
        subtitle="Your profile information drives job matching and recommendations."
        action={<button onClick={() => setEditing(true)} className="btn-primary"><User className="h-4 w-4" /> Edit profile</button>}
      />

      <div className="space-y-6">
        {/* Completeness */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-slate-900">Profile completeness</h3>
            <span className="text-sm font-semibold text-brand-800">{completion}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${completion >= 80 ? 'bg-emerald-500' : completion >= 40 ? 'bg-brand-600' : 'bg-amber-500'}`}
              style={{ width: `${completion}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-400">
            A complete profile improves your job match accuracy. Experience is optional.
          </p>
        </div>

        {/* Basic info */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Basic Information</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoField label="Full name" value={profile.full_name} />
            <InfoField label="Email" value={profile.email} />
            <InfoField label="Phone" value={profile.phone} />
            <InfoField label="Location" value={profile.location} />
          </div>
        </div>

        {/* Education */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Education</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <InfoField label="Degree" value={profile.degree} />
            <InfoField label="Branch" value={profile.branch} />
            <InfoField label="Graduation year" value={profile.graduation_year?.toString()} />
            <InfoField label="College" value={profile.college} />
          </div>
        </div>

        {/* Preferences */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Job Preferences</h3>
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2">Preferred roles</p>
              <TagList tags={profile.preferred_roles} />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 mb-2">Preferred locations</p>
              <TagList tags={profile.preferred_locations} />
            </div>
          </div>
        </div>

        {/* Skills */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Skills</h3>
          <TagList tags={skillTags} />
          {skillTags.length === 0 && <p className="text-sm text-slate-400">No skills added yet. Edit your profile to add them.</p>}
        </div>

        {/* Certifications */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Certifications</h3>
          {profile.certifications.length > 0 ? (
            <div className="space-y-2">
              {profile.certifications.map((cert, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                  <span className="text-sm text-slate-700">{cert.name}</span>
                  {cert.issuer && <span className="text-xs text-slate-400">{cert.issuer}</span>}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-400">No certifications added yet.</p>}
        </div>

        {/* Projects */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Projects</h3>
          {profile.projects.length > 0 ? (
            <div className="space-y-3">
              {profile.projects.map((proj, i) => (
                <div key={i} className="rounded-lg border border-slate-200 p-3">
                  <p className="font-medium text-slate-900">{proj.title}</p>
                  {proj.description && <p className="mt-1 text-sm text-slate-500">{proj.description}</p>}
                  {proj.technologies && proj.technologies.length > 0 && (
                    <div className="mt-2"><TagList tags={proj.technologies} /></div>
                  )}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-400">No projects added yet.</p>}
        </div>

        {/* Experience */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-4">Experience</h3>
          {profile.experience.length > 0 ? (
            <div className="space-y-3">
              {profile.experience.map((exp, i) => (
                <div key={i} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900">{exp.role}</span>
                    {exp.duration && <span className="text-xs text-slate-400">{exp.duration}</span>}
                  </div>
                  <p className="text-sm text-slate-500">{exp.company}</p>
                  {exp.description && <p className="mt-1 text-sm text-slate-500">{exp.description}</p>}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-slate-400">No experience added yet.</p>}
        </div>

        {/* Resume */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-900 mb-3">Resume</h3>
          {resumeError && (
            <div className="mb-3 flex items-start gap-2 rounded-lg bg-error-50 border border-error-200 px-3 py-2 text-sm text-error-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{resumeError}</span>
            </div>
          )}
          {profile.resume_file_name ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
                <FileText className="h-5 w-5 text-slate-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{profile.resume_file_name}</p>
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    {profile.resume_parse_status === 'completed' && <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Parsed</>}
                    {profile.resume_parse_status === 'failed' && <><AlertCircle className="h-3.5 w-3.5 text-amber-500" /> Parsed with errors — details entered manually are kept</>}
                    {profile.resume_parse_status === 'parsing' && <>Parsing…</>}
                    {(profile.resume_parse_status === 'none' || !profile.resume_parse_status) && <>Uploaded</>}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handleViewResume} className="btn-secondary text-xs">
                  <FileText className="h-3.5 w-3.5" /> View
                </button>
                <button type="button" onClick={() => setReplacingResume(true)} disabled={resumeAction === 'working'} className="btn-secondary text-xs">
                  <Upload className="h-3.5 w-3.5" /> Replace
                </button>
                <button type="button" onClick={handleDeleteResume} disabled={resumeAction === 'working'} className="btn-ghost text-xs text-error-600">
                  {resumeAction === 'working' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-slate-400">No resume uploaded yet.</p>
              <button type="button" onClick={() => setReplacingResume(true)} className="btn-primary text-xs">
                <Upload className="h-3.5 w-3.5" /> Upload resume
              </button>
            </div>
          )}
        </div>
      </div>

      <ProfileSetupModal open={editing} onClose={() => setEditing(false)} />
      <ResumeUploadModal
        open={replacingResume}
        onClose={() => {
          setReplacingResume(false);
          refresh();
        }}
      />
    </div>
  );
}

function InfoField({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-0.5 text-sm text-slate-900">{value || '—'}</p>
    </div>
  );
}

function TagList({ tags }: { tags: string[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span key={tag} className="rounded-md bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 border border-slate-200">{tag}</span>
      ))}
    </div>
  );
}
