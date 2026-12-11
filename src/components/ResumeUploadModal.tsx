import { useState, useRef, useEffect } from 'react';
import { Upload, CheckCircle2, AlertCircle, Loader2, X, Trash2, FileText } from 'lucide-react';
import { Modal } from '@/components/Modal';
import { useProfile } from '@/context/ProfileContext';
import { resumeService, MAX_RESUME_SIZE, type ParseResult } from '@/services/resumeService';

type Phase = 'idle' | 'uploading' | 'review' | 'error';

interface ExtractedState {
  full_name: string;
  phone: string;
  degree: string;
  branch: string;
  college: string;
  graduation_year: string;
  location: string;
  skills: string[];
  programming_languages: string[];
  certifications: { name: string; issuer?: string; year?: string }[];
  projects: { title: string; description?: string; technologies?: string[]; link?: string }[];
  experience: { company: string; role: string; duration?: string; description?: string }[];
}

function emptyExtracted(): ExtractedState {
  return {
    full_name: '',
    phone: '',
    degree: '',
    branch: '',
    college: '',
    graduation_year: '',
    location: '',
    skills: [],
    programming_languages: [],
    certifications: [],
    projects: [],
    experience: [],
  };
}

function parseResultToState(p: ParseResult, currentName: string): ExtractedState {
  return {
    full_name: p.full_name || currentName || '',
    phone: p.phone || '',
    degree: p.degree || '',
    branch: p.branch || '',
    college: p.college || '',
    graduation_year: p.graduation_year ? String(p.graduation_year) : '',
    location: p.location || '',
    skills: p.skills || [],
    programming_languages: p.programming_languages || [],
    certifications: p.certifications || [],
    projects: p.projects || [],
    experience: p.experience || [],
  };
}

/**
 * Resume-first onboarding. Shown after login/signup until a resume file has
 * been uploaded. Upload progress and parsing status are displayed separately.
 */
export function ResumeUploadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, update } = useProfile();
  const [phase, setPhase] = useState<Phase>('idle');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [parseStatus, setParseStatus] = useState<'waiting' | 'running' | 'done' | 'empty' | 'failed'>('waiting');
  const [parseNote, setParseNote] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string>('');
  const [uploadedSize, setUploadedSize] = useState<number>(0);
  const [extracted, setExtracted] = useState<ExtractedState>(emptyExtracted);
  const [newSkill, setNewSkill] = useState('');
  const [saving, setSaving] = useState(false);
  const [skipConfirm, setSkipConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setPhase('idle');
      setUploadPercent(0);
      setParseStatus('waiting');
      setParseNote('');
      setError(null);
      setUploadedName('');
      setUploadedSize(0);
      setExtracted(emptyExtracted());
      setSkipConfirm(false);
    }
  }, [open]);

  const handleFile = async (file: File) => {
    setError(null);
    const validationError = resumeService.validateFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!profile) {
      setError('Your profile is still loading. Please try again in a moment.');
      return;
    }

    setPhase('uploading');
    setUploadPercent(0);
    setParseStatus('waiting');

    try {
      const result = await resumeService.uploadWithProgress(profile.id, file, (pct) =>
        setUploadPercent(pct)
      );

      setUploadedName(result.fileName);
      setUploadedSize(result.fileSize);
      setUploadPercent(100);

      // Parsing is shown separately from the upload progress bar
      setParseStatus('running');
      await update({
        resume_url: result.path,
        resume_file_name: result.fileName,
        resume_file_size: result.fileSize,
        resume_parse_status: 'parsing',
        resume_parse_error: '',
        resume_parsed_at: null,
      });

      try {
        const parsed = await resumeService.parse(profile.id, result.path);
        setParseStatus('done');
        setExtracted(parseResultToState(parsed, profile.full_name || ''));
        await update({
          resume_parse_status: 'completed',
          resume_parsed_at: new Date().toISOString(),
          resume_parse_error: '',
        });
      } catch (parseErr) {
        const msg = parseErr instanceof Error ? parseErr.message : 'Parsing failed.';
        setParseStatus('failed');
        setParseNote(msg);
        await update({
          resume_parse_status: 'failed',
          resume_parse_error: msg,
        });
      }

      setPhase('review');
    } catch (err) {
      setPhase('error');
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    }
  };

  const handleSaveExtracted = async () => {
    setSaving(true);
    setError(null);
    try {
      await update({
        full_name: extracted.full_name || profile?.full_name || '',
        phone: extracted.phone,
        degree: extracted.degree,
        branch: extracted.branch,
        college: extracted.college,
        graduation_year: extracted.graduation_year ? parseInt(extracted.graduation_year, 10) : null,
        location: extracted.location,
        skills: extracted.skills,
        programming_languages: extracted.programming_languages,
        certifications: extracted.certifications.filter((c) => c.name.trim()),
        projects: extracted.projects.filter((p) => p.title.trim()),
        experience: extracted.experience.filter((e) => e.role.trim() || e.company.trim()),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your details. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleReplace = () => {
    setPhase('idle');
    setUploadPercent(0);
    setParseStatus('waiting');
    setParseNote('');
    setError(null);
    setUploadedName('');
    setExtracted(emptyExtracted());
  };

  const handleSkip = () => {
    if (!skipConfirm) {
      setSkipConfirm(true);
      return;
    }
    onClose();
  };

  const formatSize = (bytes: number): string => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <Modal open={open} onClose={() => {}} title="Upload your resume" maxWidth="max-w-2xl">
      <div className="space-y-5">
        <p className="text-sm text-slate-500">
          Upload your resume (PDF or DOCX, up to {Math.round(MAX_RESUME_SIZE / (1024 * 1024))} MB).
          It is stored privately and used to pre-fill your profile and match you to jobs.
        </p>

        {error && (
          <div className="flex items-start gap-2 rounded-lg bg-error-50 border border-error-200 px-3 py-2.5 text-sm text-error-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {phase === 'idle' && (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/50"
          >
            <Upload className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700">Click to choose your resume file</p>
            <p className="mt-1 text-xs text-slate-400">PDF or DOCX, max {Math.round(MAX_RESUME_SIZE / (1024 * 1024))} MB</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
                e.target.value = '';
              }}
            />
          </div>
        )}

        {phase === 'uploading' && (
          <div className="card p-4">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-brand-700" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-700">{uploadedName || 'Uploading…'}</p>
                <p className="text-xs text-slate-400">Uploading your file — {uploadPercent}%</p>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-700 transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
              {parseStatus === 'waiting' && (
                <><span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> Parsing starts after upload finishes</>
              )}
              {parseStatus === 'running' && (
                <><Loader2 className="h-3.5 w-3.5 animate-spin text-accent-600" /> Parsing your resume…</>
              )}
            </div>
          </div>
        )}

        {phase === 'review' && (
          <div className="space-y-4">
            <div className="card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Upload</h3>
                <button type="button" onClick={handleReplace} className="btn-ghost text-xs">
                  <Upload className="h-3.5 w-3.5" /> Replace file
                </button>
              </div>
              <div className="flex items-center gap-3 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{uploadedName}</p>
                  <p className="text-xs text-slate-500">{formatSize(uploadedSize)} — stored securely and privately</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                {parseStatus === 'running' && (
                  <><Loader2 className="h-4 w-4 animate-spin text-accent-600" /><span className="text-slate-500">Parsing resume…</span></>
                )}
                {parseStatus === 'done' && (
                  <><CheckCircle2 className="h-4 w-4 text-emerald-600" /><span className="text-slate-600">Resume parsed. Review the details below.</span></>
                )}
                {parseStatus === 'empty' && (
                  <><AlertCircle className="h-4 w-4 text-amber-500" /><span className="text-slate-600">{parseNote}</span></>
                )}
                {parseStatus === 'failed' && (
                  <><AlertCircle className="h-4 w-4 text-error-500" /><span className="text-slate-600">{parseNote} You can enter your details below.</span></>
                )}
              </div>
            </div>

            <div className="card p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Check your details</h3>
              <p className="text-xs text-slate-400">
                Edit anything that looks wrong. Experience is optional — new graduates can leave it empty.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-field">Full name</label>
                  <input className="input-field" value={extracted.full_name} onChange={(e) => setExtracted({ ...extracted, full_name: e.target.value })} />
                </div>
                <div>
                  <label className="label-field">Phone</label>
                  <input className="input-field" value={extracted.phone} onChange={(e) => setExtracted({ ...extracted, phone: e.target.value })} />
                </div>
                <div>
                  <label className="label-field">Degree</label>
                  <input className="input-field" value={extracted.degree} onChange={(e) => setExtracted({ ...extracted, degree: e.target.value })} placeholder="B.Tech" />
                </div>
                <div>
                  <label className="label-field">Branch</label>
                  <input className="input-field" value={extracted.branch} onChange={(e) => setExtracted({ ...extracted, branch: e.target.value })} placeholder="Computer Science" />
                </div>
                <div>
                  <label className="label-field">College</label>
                  <input className="input-field" value={extracted.college} onChange={(e) => setExtracted({ ...extracted, college: e.target.value })} />
                </div>
                <div>
                  <label className="label-field">Graduation year</label>
                  <input className="input-field" type="number" value={extracted.graduation_year} onChange={(e) => setExtracted({ ...extracted, graduation_year: e.target.value })} />
                </div>
                <div>
                  <label className="label-field">Location</label>
                  <input className="input-field" value={extracted.location} onChange={(e) => setExtracted({ ...extracted, location: e.target.value })} placeholder="City, State" />
                </div>
              </div>

              <div>
                <label className="label-field">Skills</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {extracted.skills.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800">
                      {s}
                      <button type="button" onClick={() => setExtracted({ ...extracted, skills: extracted.skills.filter((x) => x !== s) })}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {extracted.skills.length === 0 && <p className="text-xs text-slate-400">No skills detected yet.</p>}
                </div>
                <div className="flex gap-2">
                  <input
                    className="input-field"
                    value={newSkill}
                    onChange={(e) => setNewSkill(e.target.value)}
                    placeholder="Add a skill"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newSkill.trim()) {
                        e.preventDefault();
                        setExtracted({ ...extracted, skills: [...extracted.skills, newSkill.trim()] });
                        setNewSkill('');
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      if (newSkill.trim()) {
                        setExtracted({ ...extracted, skills: [...extracted.skills, newSkill.trim()] });
                        setNewSkill('');
                      }
                    }}
                  >
                    Add
                  </button>
                </div>
              </div>

              {extracted.experience.length > 0 && (
                <div>
                  <label className="label-field">Experience found (optional)</label>
                  <div className="space-y-2">
                    {extracted.experience.map((exp, i) => (
                      <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-slate-700">{exp.role} {exp.company && `at ${exp.company}`}</p>
                          {exp.duration && <p className="text-xs text-slate-400">{exp.duration}</p>}
                        </div>
                        <button type="button" onClick={() => setExtracted({ ...extracted, experience: extracted.experience.filter((_, idx) => idx !== i) })} className="btn-ghost text-error-500">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {extracted.projects.length > 0 && (
                <div>
                  <label className="label-field">Projects found</label>
                  <div className="space-y-2">
                    {extracted.projects.map((p, i) => (
                      <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                        <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                        <p className="min-w-0 flex-1 truncate text-sm text-slate-700">{p.title}</p>
                        <button type="button" onClick={() => setExtracted({ ...extracted, projects: extracted.projects.filter((_, idx) => idx !== i) })} className="btn-ghost text-error-500">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <button type="button" onClick={handleSkip} className="btn-ghost text-sm text-slate-500">
                {skipConfirm ? 'Are you sure? Click again to skip' : 'Skip for now'}
              </button>
              <button type="button" onClick={handleSaveExtracted} disabled={saving} className="btn-primary">
                {saving ? 'Saving…' : 'Save and continue'}
              </button>
            </div>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex justify-between gap-3 border-t border-slate-200 pt-4">
            <button type="button" onClick={handleSkip} className="btn-ghost text-sm text-slate-500">
              Skip for now
            </button>
            <button type="button" onClick={() => setPhase('idle')} className="btn-primary">
              Try again
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
