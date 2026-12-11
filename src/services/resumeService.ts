import { supabase } from '@/lib/supabase';

const BUCKET = 'resumes';
export const MAX_RESUME_SIZE = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_RESUME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

export interface ResumeUploadResult {
  path: string;
  fileName: string;
  fileSize: number;
}

export interface ParseResult {
  full_name?: string;
  phone?: string;
  degree?: string;
  branch?: string;
  college?: string;
  graduation_year?: number | null;
  location?: string;
  skills: string[];
  programming_languages: string[];
  preferred_roles: string[];
  certifications: { name: string; issuer?: string; year?: string }[];
  projects: { title: string; description?: string; technologies?: string[]; link?: string }[];
  experience: { company: string; role: string; duration?: string; description?: string }[];
}

export const resumeService = {
  validateFile(file: File): string | null {
    const typeOk = (ALLOWED_RESUME_TYPES as readonly string[]).includes(file.type);
    const extOk = /\.(pdf|docx)$/i.test(file.name);
    if (!typeOk && !extOk) {
      return 'Please upload a PDF or DOCX file.';
    }
    if (file.size > MAX_RESUME_SIZE) {
      return 'File is too large. Maximum size is 5 MB.';
    }
    if (file.size === 0) {
      return 'The file appears to be empty.';
    }
    return null;
  },

  /**
   * Uploads to private storage with real progress reporting via XMLHttpRequest
   * (supabase-js upload() does not expose progress callbacks).
   * Progress is capped at 90% until the server confirms the response.
   */
  uploadWithProgress(
    userId: string,
    file: File,
    onProgress: (percent: number) => void
  ): Promise<ResumeUploadResult> {
    return new Promise((resolve, reject) => {
      const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'pdf';
      const path = `${userId}/resume-${Date.now()}.${ext}`;
      const url = `${import.meta.env.VITE_SUPABASE_URL as string}/storage/v1/object/${BUCKET}/${path}`;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('Authorization', `Bearer ${anonKey}`);
      xhr.setRequestHeader('apikey', anonKey);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 90);
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve({ path, fileName: file.name, fileSize: file.size });
        } else {
          let message = `Upload failed (${xhr.status})`;
          try {
            const body = JSON.parse(xhr.responseText);
            if (body.message) message = body.message;
            else if (body.error) message = body.error;
          } catch {
            // keep default message
          }
          reject(new Error(message));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload. Please try again.'));
      xhr.onabort = () => reject(new Error('Upload cancelled.'));

      xhr.send(file);
    });
  },

  async deleteFile(userId: string, path: string): Promise<void> {
    if (!path) return;
    const storagePath = path.startsWith(`${userId}/`) ? path : `${userId}/${path}`;
    const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
    if (error) throw error;
  },

  async createSignedUrl(userId: string, path: string): Promise<string> {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
    if (error) throw error;
    return data.signedUrl;
  },

  /**
   * Calls the parse-resume edge function. Returns only fields actually found
   * in the document — never invented values. Parsing status is tracked
   * separately in the profile (resume_parse_status) so the UI can show
   * parsing progress separately from upload progress.
   */
  async parse(userId: string, path: string): Promise<ParseResult> {
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL as string}/functions/v1/parse-resume`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY as string}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
        },
        body: JSON.stringify({ userId, path }),
      }
    );

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Parsing failed (${res.status})`);
    }

    const data = await res.json();
    if (!data || typeof data !== 'object' || !Array.isArray(data.skills)) {
      throw new Error('Unexpected parsing response from the server.');
    }
    return data as ParseResult;
  },
};
