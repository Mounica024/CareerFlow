/*
# Resume upload, resume parsing status, and application notes/reminders

1. Purpose
CareerFlow previously stored only a resume URL as plain text. This migration adds
real resume file storage (Supabase Storage), per-user resume metadata (file name,
size, parsing status), and richer application tracking (notes, reminders, status
history already exists via application_events).

2. New Columns (modified tables)
- `profiles`
  - `resume_file_name` (text) — original file name of the uploaded resume
  - `resume_file_size` (int) — size in bytes, for display and limits
  - `resume_parsed_at` (timestamptz) — when parsing last completed
  - `resume_parse_status` (text) — one of: 'none' | 'parsing' | 'completed' | 'failed'
  - `resume_parse_error` (text) — error message when parsing fails
- `applications`
  - `notes` (text) — free-form notes the user writes about this application
  - `reminder_at` (timestamptz) — optional reminder date/time
  - `reminder_note` (text) — what the reminder is about
  - `status_source` (text) — 'user' or 'employer_verified'; distinguishes who last set the status
  - `status_updated_at` (timestamptz) — when the status was last changed
3. Storage
- Creates a private storage bucket `resumes`. Only the authenticated owner of a
  file may upload, read, update or delete their own files (folder named by user id).
4. Security
- No new tables; all existing RLS remains. New columns inherit table RLS.
- Storage policies scope every operation to auth.uid() = folder name.
- No data is deleted or rewritten; existing rows get empty/default values.
*/

-- ============ profiles: resume metadata ============
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS resume_file_name text DEFAULT '';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS resume_file_size int DEFAULT NULL;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS resume_parsed_at timestamptz DEFAULT NULL;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS resume_parse_status text DEFAULT 'none';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS resume_parse_error text DEFAULT '';

-- ============ applications: notes, reminders, status source ============
ALTER TABLE applications ADD COLUMN IF NOT EXISTS notes text DEFAULT '';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS reminder_at timestamptz DEFAULT NULL;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS reminder_note text DEFAULT '';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS status_source text DEFAULT 'user';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS status_updated_at timestamptz DEFAULT now();

-- ============ Storage bucket: private resumes ============
INSERT INTO storage.buckets (id, name, public)
VALUES ('resumes', 'resumes', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users can upload own resume" ON storage.objects;
CREATE POLICY "Users can upload own resume"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users can read own resume" ON storage.objects;
CREATE POLICY "Users can read own resume"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users can update own resume" ON storage.objects;
CREATE POLICY "Users can update own resume"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Users can delete own resume" ON storage.objects;
CREATE POLICY "Users can delete own resume"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);
