'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, testConnection } from '@/lib/firebase';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL } from '@/lib/i18n';
import {
  claimAdminInvite,
  loadOrBootstrapAdmin,
  loadSystemSettings,
  subscribeAdminRecord,
  subscribeUserProfile,
  updateUserLanguagePreference,
} from '@/lib/voting-service';
import type {
  AdminInviteRecord,
  AdminRecord,
  Language,
  SystemSettingsRecord,
  UserProfile,
} from '@/lib/types';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PublicVotingApp } from '@/components/PublicVotingApp';
import { AdminDashboard } from '@/components/admin/AdminDashboard';

const LANG_STORAGE_KEY = 'votecom_lang';

export default function HomePage() {
  const [language, setLanguage] = useState<Language>('en');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authRevision, setAuthRevision] = useState(0);
  const [verifiedAccessUid, setVerifiedAccessUid] = useState<string | null>(null);
  const [profileState, setProfileState] = useState<{
    uid: string;
    data: UserProfile | null;
  } | null>(null);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [pendingInvite, setPendingInvite] = useState<AdminInviteRecord | null>(null);
  const [settings, setSettings] = useState<SystemSettingsRecord | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [isRegistrationFlow, setIsRegistrationFlow] = useState(false);
  const [authActionBusy, setAuthActionBusy] = useState(false);

  const sawExistingProfileRef = useRef<Set<string>>(new Set());
  const autoRedirectedSuperAdminUidRef = useRef<string | null>(null);
  const registrationFlowRef = useRef(false);
  const authActionInProgressRef = useRef(false);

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

  // Restore saved language preference, test Firestore connection, and load public settings on boot
  useEffect(() => {
    let cancelled = false;
    testConnection();
    const id = window.requestAnimationFrame(() => {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'my') {
        setLanguage(saved);
      }
    });
    loadSystemSettings()
      .then((sys) => {
        if (!cancelled && sys) {
          setSettings(sys);
          if (!window.localStorage.getItem(LANG_STORAGE_KEY)) {
            setLanguage(sys.defaultLanguage);
          }
        }
      })
      .catch(() => {
        // Ignore if global settings document has not been created yet
      });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
    };
  }, []);

  // Sync HTML lang attribute for proper Myanmar typography
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const handleRegistrationFlowChange = useCallback((active: boolean) => {
    registrationFlowRef.current = active;
    setIsRegistrationFlow(active);
  }, []);

  const handleAuthActionBusyChange = useCallback((busy: boolean) => {
    authActionInProgressRef.current = busy;
    setAuthActionBusy(busy);
  }, []);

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
      setVerifiedAccessUid(user.uid);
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
    } finally {
      setVerifiedAccessUid(user.uid);
    }
  }, [applyAdminRecord]);

  // Listen to Firebase Authentication state changes
  useEffect(() => {
    const unsub = onIdTokenChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        sawExistingProfileRef.current.clear();
        autoRedirectedSuperAdminUidRef.current = null;
        setVerifiedAccessUid(null);
        setProfileState(null);
        setAdminRecord(null);
        setPendingInvite(null);
        setShowAdmin(false);
      }
    });

    return () => unsub();
  }, []);

  // Synchronize verified user admin/settings access only when not mid-auth-handshake/deletion
  useEffect(() => {
    if (!firebaseUser || authActionBusy) {
      return;
    }
    let cancelled = false;
    (async () => {
      await syncVerifiedUserAccess(firebaseUser);
      if (cancelled || !auth.currentUser || auth.currentUser.uid !== firebaseUser.uid) {
        return;
      }
      try {
        const sys = await loadSystemSettings();
        if (!cancelled && sys) {
          setSettings(sys);
          if (!window.localStorage.getItem(LANG_STORAGE_KEY)) {
            setLanguage(sys.defaultLanguage);
          }
        }
      } catch {
        // Ignore if not yet created
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, authActionBusy, authRevision, syncVerifiedUserAccess]);

  // Subscribe to current voter's profile document once email is verified.
  // Never auto-register a Firestore profile without explicit Create Account flow.
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || authActionBusy) {
      return;
    }
    const uid = firebaseUser.uid;
    const isBootstrappedSuperAdmin =
      (firebaseUser.email || '').trim().toLowerCase() ===
      BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();

    const unsub = subscribeUserProfile(uid, (profile) => {
      setProfileState({ uid, data: profile });
      if (profile) {
        sawExistingProfileRef.current.add(uid);
        if (profile.language && !window.localStorage.getItem(LANG_STORAGE_KEY)) {
          setLanguage(profile.language);
        }
        return;
      }

      // If an existing user's profile was deleted by Super Admin during an active session,
      // revoke their live client session immediately and attempt to purge their Auth credential.
      if (sawExistingProfileRef.current.has(uid)) {
        sawExistingProfileRef.current.delete(uid);
        setAdminRecord(null);
        setPendingInvite(null);
        setShowAdmin(false);
        if (isBootstrappedSuperAdmin) {
          signOut(auth).catch(() => {});
        } else {
          firebaseUser.delete().catch(() => signOut(auth).catch(() => {}));
        }
      }
    });
    return () => unsub();
  }, [firebaseUser, authActionBusy, authRevision]);

  // Clear stale persisted Firebase Auth sessions when Firestore profile was deleted while offline
  useEffect(() => {
    if (
      !firebaseUser ||
      !firebaseUser.emailVerified ||
      profileState?.uid !== firebaseUser.uid ||
      profileState.data !== null ||
      verifiedAccessUid !== firebaseUser.uid ||
      adminRecord ||
      pendingInvite
    ) {
      return;
    }
    const emailLower = (firebaseUser.email || '').trim().toLowerCase();
    if (emailLower === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (authActionInProgressRef.current || registrationFlowRef.current) {
        return;
      }
      const current = auth.currentUser;
      if (!current || current.uid !== firebaseUser.uid) {
        return;
      }
      signOut(auth).catch(() => {
        // Non-fatal
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [firebaseUser, profileState, verifiedAccessUid, adminRecord, pendingInvite]);

  // Keep verified admin authorization record synchronized in real time with Firestore
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || authActionBusy) {
      return;
    }
    const uid = firebaseUser.uid;
    const unsub = subscribeAdminRecord(uid, (record) => {
      applyAdminRecord(uid, record);
    });
    return () => unsub();
  }, [firebaseUser, authActionBusy, authRevision, applyAdminRecord]);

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
          isRegistrationFlow={isRegistrationFlow}
          onRegistrationFlowChange={handleRegistrationFlowChange}
          onAuthActionBusyChange={handleAuthActionBusyChange}
          settings={settings}
        />
      )}
    </ErrorBoundary>
  );
}
