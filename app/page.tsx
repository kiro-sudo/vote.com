'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, testConnection } from '@/lib/firebase';
import {
  claimAdminInvite,
  loadOrBootstrapAdmin,
  loadSystemSettings,
  registerUserProfile,
  subscribeAdminRecord,
  subscribeUserProfile,
  updateUserLanguagePreference,
} from '@/lib/voting-service';
import type {
  AdminInviteRecord,
  AdminRecord,
  AuthProviderKind,
  Language,
  SystemSettingsRecord,
  UserProfile,
} from '@/lib/types';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PublicVotingApp } from '@/components/PublicVotingApp';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

const LANG_STORAGE_KEY = 'votecom_lang';

function detectAuthProvider(user: FirebaseUser): AuthProviderKind {
  const isGoogle = user.providerData.some((p) => p.providerId === 'google.com');
  return isGoogle ? 'google' : 'password';
}

export default function HomePage() {
  const [language, setLanguage] = useState<Language>('en');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authRevision, setAuthRevision] = useState(0);
  const [profileState, setProfileState] = useState<{
    uid: string;
    data: UserProfile | null;
  } | null>(null);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [pendingInvite, setPendingInvite] = useState<AdminInviteRecord | null>(null);
  const [settings, setSettings] = useState<SystemSettingsRecord | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);

  const languageRef = useRef<Language>('en');
  const autoRegAttemptedRef = useRef<Set<string>>(new Set());
  const sawExistingProfileRef = useRef<Set<string>>(new Set());
  const autoRedirectedSuperAdminUidRef = useRef<string | null>(null);

  const userProfile =
    firebaseUser?.emailVerified && profileState?.uid === firebaseUser.uid
      ? profileState.data
      : null;

  const canAccessAdmin = Boolean(
    firebaseUser?.emailVerified &&
      adminRecord?.status === 'active' &&
      (adminRecord.role === 'super_admin' || adminRecord.role === 'election_admin') &&
      userProfile?.status !== 'disabled'
  );

  // Restore saved language preference & test Firestore connection on boot
  useEffect(() => {
    testConnection();
    const id = window.requestAnimationFrame(() => {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'my') {
        languageRef.current = saved;
        setLanguage(saved);
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  // Sync HTML lang attribute for proper Myanmar typography
  useEffect(() => {
    languageRef.current = language;
    document.documentElement.lang = language;
  }, [language]);

  const applyAdminRecord = useCallback((uid: string, record: AdminRecord | null) => {
    setAdminRecord(record);
    if (record?.status === 'active' && record.role === 'super_admin') {
      if (autoRedirectedSuperAdminUidRef.current !== uid) {
        autoRedirectedSuperAdminUidRef.current = uid;
        setShowAdmin(true);
      }
    } else {
      autoRedirectedSuperAdminUidRef.current = null;
    }
  }, []);

  const syncVerifiedUserAccess = useCallback(async (user: FirebaseUser) => {
    if (!user.emailVerified || !user.email) {
      applyAdminRecord(user.uid, null);
      setPendingInvite(null);
      return;
    }
    try {
      const { admin, pendingInvite: invite } = await loadOrBootstrapAdmin({
        uid: user.uid,
        email: user.email,
        fullName: user.displayName || 'Administrator',
      });
      applyAdminRecord(user.uid, admin);
      setPendingInvite(invite);
    } catch {
      applyAdminRecord(user.uid, null);
      setPendingInvite(null);
    }
  }, [applyAdminRecord]);

  // Listen to Firebase Authentication & token refresh events
  useEffect(() => {
    const unsub = onIdTokenChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        sawExistingProfileRef.current.clear();
        autoRegAttemptedRef.current.clear();
        autoRedirectedSuperAdminUidRef.current = null;
        setProfileState(null);
        setAdminRecord(null);
        setPendingInvite(null);
        setShowAdmin(false);
        return;
      }

      await syncVerifiedUserAccess(user);

      try {
        const sys = await loadSystemSettings();
        if (sys) {
          setSettings(sys);
          if (!window.localStorage.getItem(LANG_STORAGE_KEY)) {
            setLanguage(sys.defaultLanguage);
          }
        }
      } catch {
        // Ignore if not yet created
      }
    });

    return () => unsub();
  }, [syncVerifiedUserAccess]);

  // Subscribe to current voter's profile document once email is verified
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return;
    }
    const uid = firebaseUser.uid;
    const email = firebaseUser.email || '';
    const displayName = firebaseUser.displayName?.trim() || '';
    const authProvider = detectAuthProvider(firebaseUser);

    const unsub = subscribeUserProfile(uid, (profile) => {
      setProfileState({ uid, data: profile });
      if (profile) {
        sawExistingProfileRef.current.add(uid);
        autoRegAttemptedRef.current.add(uid);
        if (profile.language && !window.localStorage.getItem(LANG_STORAGE_KEY)) {
          setLanguage(profile.language);
        }
        return;
      }

      // If an existing user's profile was deleted by Super Admin during an active session,
      // revoke their live client session immediately and never silently recreate their profile.
      if (sawExistingProfileRef.current.has(uid)) {
        sawExistingProfileRef.current.delete(uid);
        setAdminRecord(null);
        setPendingInvite(null);
        setShowAdmin(false);
        signOut(auth).catch(() => {
          // Non-fatal
        });
        return;
      }

      if (
        email &&
        displayName &&
        !autoRegAttemptedRef.current.has(uid)
      ) {
        autoRegAttemptedRef.current.add(uid);
        registerUserProfile({
          uid,
          email,
          fullName: displayName,
          authProvider,
          language: languageRef.current,
        }).catch(() => {
          // Fallback handled in AuthPanel profile completion form
        });
      }
    });
    return () => unsub();
  }, [firebaseUser, authRevision]);

  // Keep verified admin authorization record synchronized in real time with Firestore
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return;
    }
    const uid = firebaseUser.uid;
    const unsub = subscribeAdminRecord(uid, (record) => {
      applyAdminRecord(uid, record);
    });
    return () => unsub();
  }, [firebaseUser, authRevision, applyAdminRecord]);

  const handleSignOut = useCallback(async () => {
    if (!canAccessAdmin) {
      return;
    }
    autoRedirectedSuperAdminUidRef.current = null;
    setShowAdmin(false);
    await signOut(auth);
  }, [canAccessAdmin]);

  const handleRefreshAuth = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    setFirebaseUser(auth.currentUser);
    setAuthRevision((r) => r + 1);
    if (auth.currentUser?.emailVerified) {
      await syncVerifiedUserAccess(auth.currentUser);
      return true;
    }
    return false;
  }, [syncVerifiedUserAccess]);

  async function handleChangeLanguage(next: Language) {
    setLanguage(next);
    window.localStorage.setItem(LANG_STORAGE_KEY, next);
    if (firebaseUser && userProfile) {
      try {
        await updateUserLanguagePreference(firebaseUser.uid, next);
      } catch {
        // Non-fatal
      }
    }
  }

  async function handleClaimInvite() {
    if (!firebaseUser || !firebaseUser.email || !pendingInvite) return;
    const claimed = await claimAdminInvite({
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      invite: pendingInvite,
    });
    setAdminRecord(claimed);
    setPendingInvite(null);
    setShowAdmin(true);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center p-6">
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[20px] px-7 py-5 flex items-center gap-3.5 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
          <span className="text-base font-semibold text-[#0F172A]">Loading Vote.com...</span>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {showAdmin && canAccessAdmin && adminRecord ? (
        <AdminDashboard
          language={language}
          onChangeLanguage={handleChangeLanguage}
          admin={adminRecord}
          settings={settings}
          onUpdateSettings={setSettings}
          onExitAdmin={() => setShowAdmin(false)}
          onSignOut={handleSignOut}
        />
      ) : (
        <PublicVotingApp
          language={language}
          onChangeLanguage={handleChangeLanguage}
          firebaseUser={firebaseUser}
          userProfile={userProfile}
          adminRecord={adminRecord}
          canSignOut={canAccessAdmin}
          onSignOut={handleSignOut}
          pendingInvite={pendingInvite}
          onClaimInvite={handleClaimInvite}
          onOpenAdmin={() => setShowAdmin(true)}
          onRefreshAuth={handleRefreshAuth}
          settings={settings}
        />
      )}
    </ErrorBoundary>
  );
}
