import { useAuth } from '@/context/AuthContext';
import { profileService } from '@/services/profileService';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Profile } from '@/types';

function isProfileEmpty(p: Profile | null): boolean {
  if (!p) return true;
  return !p.full_name?.trim() && p.skills.length === 0 && p.programming_languages.length === 0 && !p.degree?.trim();
}

/** A user needs resume onboarding when they have not uploaded a resume file yet. */
function needsResumeOnboarding(p: Profile | null): boolean {
  if (!p) return true;
  return !p.resume_file_name;
}

interface ProfileContextValue {
  profile: Profile | null;
  loading: boolean;
  loadError: string | null;
  needsSetup: boolean;
  setNeedsSetup: (v: boolean) => void;
  /** True until the user has uploaded a resume file at least once. */
  needsResume: boolean;
  setNeedsResume: (v: boolean) => void;
  refresh: () => Promise<void>;
  update: (data: Partial<Profile>) => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | undefined>(undefined);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [needsResume, setNeedsResume] = useState(false);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setLoading(false);
      setNeedsSetup(false);
      setNeedsResume(false);
      setLoadError(null);
      return;
    }

    let cancelled = false;

    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        let p = await profileService.getProfile(user.id);
        if (!p && !cancelled) {
          p = await profileService.createProfile(user.id, user.email || '', {
            email: user.email || '',
          });
        }
        if (!cancelled) {
          setProfile(p);
          setNeedsSetup(isProfileEmpty(p));
          setNeedsResume(needsResumeOnboarding(p));
        }
      } catch (err) {
        if (!cancelled) {
          setProfile(null);
          setLoadError(
            err instanceof Error
              ? `Could not load your profile: ${err.message}`
              : 'Could not load your profile. Please try again.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const refresh = async () => {
    if (!user) return;
    const p = await profileService.getProfile(user.id);
    setProfile(p);
    setNeedsSetup(isProfileEmpty(p));
    setNeedsResume(needsResumeOnboarding(p));
  };

  const update = async (data: Partial<Profile>) => {
    if (!user) return;
    const updated = await profileService.updateProfile(user.id, data);
    setProfile(updated);
    setNeedsSetup(isProfileEmpty(updated));
    setNeedsResume(needsResumeOnboarding(updated));
  };

  return (
    <ProfileContext.Provider
      value={{ profile, loading, loadError, needsSetup, setNeedsSetup, needsResume, setNeedsResume, refresh, update }}
    >
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile() {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used within ProfileProvider');
  return ctx;
}
