'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  linkWithCredential,
  linkWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type AuthCredential,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  History,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Vote,
} from 'lucide-react';
import { auth, getIsolatedAdminVerifyClients } from '@/lib/firebase';
import {
  verifyAndPromoteAdminEmailSignIn,
  verifyAndPromoteAdminGoogleSignIn,
} from '@/lib/admin-auth-verify';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL, getDictionary } from '@/lib/i18n';
import {
  checkExistingAccountAccess,
  fetchMyElectionParticipations,
  registerUserProfile,
  subscribeMyVotingHistory,
  updateUserFullName,
} from '@/lib/voting-service';
import type {
  AuthProviderKind,
  ElectionRecord,
  Language,
  ParticipationRecord,
  UserProfile,
  VotingHistoryRecord,
} from '@/lib/types';

interface AuthPanelProps {
  language: Language;
  firebaseUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  elections?: ElectionRecord[];
  canSignOut?: boolean;
  onSignOut?: () => Promise<void> | void;
  onRefreshAuth?: () => Promise<boolean>;
  onAuthComplete?: () => void;
  onBackToElections?: () => void;
  defaultAdminSignIn?: boolean;
  isRegistrationFlow?: boolean;
  onRegistrationFlowChange?: (active: boolean) => void;
  onAuthActionBusyChange?: (busy: boolean) => void;
}

type AuthScreenMode = 'welcome' | 'signin' | 'register' | 'reset' | 'link_google' | 'admin_signin';

function getProviderFromFirebaseUser(user: FirebaseUser): AuthProviderKind {
  return user.providerData.some((p) => p.providerId === 'google.com')
    ? 'google'
    : 'password';
}

function formatHistoryDate(ts: unknown, language: Language): string {
  if (!ts) return '—';
  let date: Date | null = null;
  if (
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'number' || typeof ts === 'string') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '—';
  return date.toLocaleString(language === 'my' ? 'en-GB' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AuthPanel({
  language,
  firebaseUser,
  userProfile,
  elections = [],
  canSignOut = false,
  onSignOut,
  onRefreshAuth,
  onAuthComplete,
  onBackToElections,
  defaultAdminSignIn = false,
  isRegistrationFlow = false,
  onRegistrationFlowChange,
  onAuthActionBusyChange,
}: AuthPanelProps) {
  const t = getDictionary(language);
  const [mode, setMode] = useState<AuthScreenMode>(
    defaultAdminSignIn && !canSignOut ? 'admin_signin' : 'welcome'
  );
  const [accountTab, setAccountTab] = useState<'profile' | 'history'>('profile');
  const [votingHistory, setVotingHistory] = useState<VotingHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [legacyParticipations, setLegacyParticipations] = useState<ParticipationRecord[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [pendingRegName, setPendingRegName] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [editedName, setEditedName] = useState('');
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [newLinkPassword, setNewLinkPassword] = useState('');
  const [pendingLinkCred, setPendingLinkCred] = useState<AuthCredential | null>(null);
  const [pendingLinkEmail, setPendingLinkEmail] = useState('');
  const [linkOriginMode, setLinkOriginMode] = useState<'signin' | 'register'>('signin');
  const [showRecreateCta, setShowRecreateCta] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const uid = firebaseUser?.uid ?? '';
  const hasVerifiedProfile = Boolean(firebaseUser && userProfile);
  const electionsKey = useMemo(() => elections.map((e) => e.id).join(','), [elections]);

  useEffect(() => {
    if (!uid || !hasVerifiedProfile) {
      return;
    }
    const rafId = window.requestAnimationFrame(() => setHistoryLoading(true));
    const unsub = subscribeMyVotingHistory(
      uid,
      (records) => {
        setVotingHistory(records);
        setHistoryLoading(false);
      },
      () => {
        setHistoryLoading(false);
      }
    );
    return () => {
      window.cancelAnimationFrame(rafId);
      unsub();
    };
  }, [uid, hasVerifiedProfile]);

  useEffect(() => {
    if (!uid || !hasVerifiedProfile || !electionsKey) {
      return;
    }
    let cancelled = false;
    const ids = electionsKey.split(',').filter(Boolean);
    fetchMyElectionParticipations(uid, ids)
      .then((records) => {
        if (!cancelled) setLegacyParticipations(records);
      })
      .catch(() => {
        if (!cancelled) setLegacyParticipations([]);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, hasVerifiedProfile, electionsKey]);

  function mapAuthError(err: unknown): string {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return `${t.auth.providerSetupNotice} (auth/operation-not-allowed)`;
    }
    if (msg.includes('auth/email-already-in-use')) {
      return t.auth.duplicateEmailError;
    }
    if (msg.includes('auth/account-exists-with-different-credential')) {
      return t.auth.differentCredentialError;
    }
    if (
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/user-not-found')
    ) {
      return t.auth.invalidCredentialsError;
    }
    if (msg.includes('auth/weak-password')) {
      return t.auth.validationPassword;
    }
    if (msg.includes('auth/invalid-email')) {
      return t.auth.validationEmail;
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return t.common.cancel;
    }
    return msg;
  }

  async function purgeOrSignOutUser(user: FirebaseUser): Promise<void> {
    const emailLower = (user.email || '').trim().toLowerCase();
    if (emailLower === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) {
      await signOut(auth).catch(() => {});
      return;
    }
    try {
      await user.delete();
    } catch {
      await signOut(auth).catch(() => {});
    }
  }

  function setActionBusy(active: boolean) {
    setBusy(active);
    onAuthActionBusyChange?.(active);
  }

  function clearMessages() {
    setErrorMsg('');
    setInfoMsg('');
    setShowRecreateCta(false);
  }

  function rejectUnregisteredSignIn(targetEmail?: string | null) {
    if (targetEmail) {
      setEmail(targetEmail);
    }
    setPassword('');
    setShowRecreateCta(true);
    setErrorMsg(t.auth.accountNotFoundOrDeletedError);
  }

  async function finalizeRecreatedAccount(user: FirebaseUser, createdEmail: string) {
    onRegistrationFlowChange?.(false);
    setPendingRegName('');
    setFullName('');
    setPassword('');
    setEmail(createdEmail);
    const emailLower = createdEmail.trim().toLowerCase();
    if (emailLower !== BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) {
      await signOut(auth).catch(() => {});
    }
    setMode('signin');
    setShowRecreateCta(false);
    setErrorMsg('');
    setInfoMsg(t.auth.accountRecreatedSignInPrompt);
  }

  async function handleGoogleSignIn(forAdmin = false) {
    clearMessages();
    onRegistrationFlowChange?.(false);

    if (forAdmin) {
      setActionBusy(true);
      const { verifyAuth, verifyDb } = getIsolatedAdminVerifyClients();
      try {
        const result = await verifyAndPromoteAdminGoogleSignIn({
          primaryAuth: auth,
          verifyAuth,
          verifyDb,
        });
        if (!result.ok) {
          if (result.reason === 'unverified_google') {
            setErrorMsg(t.auth.googleUnverifiedError);
          } else if (result.reason === 'missing_credential') {
            setErrorMsg(t.auth.differentCredentialError);
          } else if (result.reason === 'not_authorized_locked') {
            setErrorMsg(t.auth.adminSignInNotAuthorizedLocked);
          } else {
            setErrorMsg(t.auth.adminSignInNotAuthorized);
          }
          return;
        }

        setMode('welcome');
        if (onAuthComplete) onAuthComplete();
      } catch (err: unknown) {
        const firebaseErr = err as { code?: string };
        if (firebaseErr?.code === 'auth/account-exists-with-different-credential') {
          setErrorMsg(t.auth.differentCredentialError);
          return;
        }
        setErrorMsg(mapAuthError(err));
      } finally {
        setActionBusy(false);
      }
      return;
    }

    if (auth.currentUser && !canSignOut) {
      return;
    }

    setActionBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      if (!cred.user.emailVerified) {
        await signOut(auth).catch(() => {});
        setErrorMsg(t.auth.googleUnverifiedError);
        return;
      }

      const access = await checkExistingAccountAccess(cred.user.uid, cred.user.email || '');
      if (!access.hasAccount) {
        await purgeOrSignOutUser(cred.user);
        rejectUnregisteredSignIn(cred.user.email);
        return;
      }

      setMode('welcome');
      if (onAuthComplete) onAuthComplete();
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; customData?: { email?: string } };
      if (firebaseErr?.code === 'auth/account-exists-with-different-credential') {
        const oauthCred = GoogleAuthProvider.credentialFromError(err as never);
        const existingEmail = firebaseErr.customData?.email || '';
        if (oauthCred && existingEmail) {
          setPendingLinkCred(oauthCred);
          setPendingLinkEmail(existingEmail);
          setLinkOriginMode('signin');
          setPassword('');
          setMode('link_google');
          return;
        }
        setErrorMsg(t.auth.differentCredentialError);
        return;
      }
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleGoogleCreateAccount() {
    clearMessages();
    onRegistrationFlowChange?.(true);
    setActionBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      if (!cred.user.emailVerified) {
        onRegistrationFlowChange?.(false);
        await signOut(auth).catch(() => {});
        setErrorMsg(t.auth.googleUnverifiedError);
        return;
      }

      const access = await checkExistingAccountAccess(cred.user.uid, cred.user.email || '');
      if (access.hasUserProfile) {
        onRegistrationFlowChange?.(false);
        await signOut(auth).catch(() => {});
        setEmail(cred.user.email || '');
        setMode('signin');
        setErrorMsg(
          access.userStatus === 'disabled' ? t.auth.accountDisabledBody : t.auth.duplicateEmailError
        );
        return;
      }

      const resolvedName = (fullName.trim() || cred.user.displayName?.trim() || '').slice(0, 120);
      if (!resolvedName) {
        setPendingRegName('');
        return;
      }

      await registerUserProfile({
        uid: cred.user.uid,
        email: cred.user.email || '',
        fullName: resolvedName,
        authProvider: 'google',
        language,
      });

      if (access.isBootstrappedSuperAdmin || access.hasActiveAdmin) {
        onRegistrationFlowChange?.(false);
        setMode('welcome');
        if (onAuthComplete) onAuthComplete();
        return;
      }

      await finalizeRecreatedAccount(cred.user, cred.user.email || '');
    } catch (err: unknown) {
      const firebaseErr = err as { code?: string; customData?: { email?: string } };
      if (firebaseErr?.code === 'auth/account-exists-with-different-credential') {
        const oauthCred = GoogleAuthProvider.credentialFromError(err as never);
        const existingEmail = firebaseErr.customData?.email || '';
        if (oauthCred && existingEmail) {
          setPendingLinkCred(oauthCred);
          setPendingLinkEmail(existingEmail);
          setLinkOriginMode('register');
          setPassword('');
          setMode('link_google');
          return;
        }
        onRegistrationFlowChange?.(false);
        setErrorMsg(t.auth.differentCredentialError);
        return;
      }
      onRegistrationFlowChange?.(false);
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleLinkGoogleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingLinkEmail || !pendingLinkCred) return;
    if (password.length < 8) {
      setErrorMsg(t.auth.validationPassword);
      return;
    }
    clearMessages();
    setActionBusy(true);
    try {
      const userCred = await signInWithEmailAndPassword(auth, pendingLinkEmail, password);
      await linkWithCredential(userCred.user, pendingLinkCred);
      const access = await checkExistingAccountAccess(userCred.user.uid, pendingLinkEmail);

      setPendingLinkCred(null);
      setPendingLinkEmail('');
      setPassword('');

      if (linkOriginMode === 'register') {
        if (access.hasUserProfile) {
          onRegistrationFlowChange?.(false);
          await signOut(auth).catch(() => {});
          setMode('signin');
          setErrorMsg(
            access.userStatus === 'disabled' ? t.auth.accountDisabledBody : t.auth.duplicateEmailError
          );
          return;
        }
        const resolvedName = (
          fullName.trim() ||
          pendingRegName.trim() ||
          userCred.user.displayName?.trim() ||
          ''
        ).slice(0, 120);
        if (!resolvedName) {
          onRegistrationFlowChange?.(true);
          if (onRefreshAuth) await onRefreshAuth();
          return;
        }
        await registerUserProfile({
          uid: userCred.user.uid,
          email: userCred.user.email || pendingLinkEmail,
          fullName: resolvedName,
          authProvider: 'google',
          language,
        });
        await finalizeRecreatedAccount(userCred.user, userCred.user.email || pendingLinkEmail);
        return;
      }

      if (!access.hasAccount) {
        onRegistrationFlowChange?.(false);
        await purgeOrSignOutUser(userCred.user);
        setMode('signin');
        rejectUnregisteredSignIn(pendingLinkEmail);
        return;
      }

      if (onRefreshAuth) await onRefreshAuth();
      if (onAuthComplete) onAuthComplete();
    } catch (err) {
      onRegistrationFlowChange?.(false);
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg(t.auth.validationEmail);
      return;
    }

    if (mode === 'reset') {
      setActionBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg(t.auth.resetEmailSentSuccess);
      } catch (err) {
        setErrorMsg(mapAuthError(err));
      } finally {
        setActionBusy(false);
      }
      return;
    }

    if (password.length < 8) {
      setErrorMsg(t.auth.validationPassword);
      return;
    }

    if (mode === 'register') {
      const cleanName = fullName.trim();
      if (!cleanName || cleanName.length > 120) {
        setErrorMsg(t.auth.validationName);
        return;
      }

      onRegistrationFlowChange?.(true);
      setPendingRegName(cleanName);
      setActionBusy(true);

      const beginVerification = async (user: FirebaseUser) => {
        await updateProfile(user, { displayName: cleanName });
        await sendEmailVerification(user);
        setInfoMsg(t.auth.verifyEmailBody);
      };

      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await beginVerification(cred.user);
      } catch (err) {
        const firebaseErr = err as { code?: string };
        if (firebaseErr?.code === 'auth/email-already-in-use') {
          try {
            const existingCred = await signInWithEmailAndPassword(auth, cleanEmail, password);
            const access = await checkExistingAccountAccess(existingCred.user.uid, cleanEmail);
            if (access.hasAccount) {
              onRegistrationFlowChange?.(false);
              setPendingRegName('');
              await signOut(auth).catch(() => {});
              setErrorMsg(
                access.userStatus === 'disabled'
                  ? t.auth.accountDisabledBody
                  : t.auth.duplicateEmailError
              );
              return;
            }
            // Orphaned Starter-Tier Firebase Auth credential after Admin deleted Firestore user:
            // purge the old Auth record and recreate a fresh account with a new UID.
            await purgeOrSignOutUser(existingCred.user);
            const freshCred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
            await beginVerification(freshCred.user);
          } catch {
            onRegistrationFlowChange?.(false);
            setPendingRegName('');
            setErrorMsg(t.auth.existingAuthRecoveryHint);
          }
          return;
        }
        onRegistrationFlowChange?.(false);
        setPendingRegName('');
        setErrorMsg(mapAuthError(err));
      } finally {
        setActionBusy(false);
      }
      return;
    }

    if (mode === 'admin_signin') {
      onRegistrationFlowChange?.(false);
      setActionBusy(true);
      const { verifyAuth, verifyDb } = getIsolatedAdminVerifyClients();
      try {
        const result = await verifyAndPromoteAdminEmailSignIn({
          primaryAuth: auth,
          verifyAuth,
          verifyDb,
          email: cleanEmail,
          password,
        });
        if (!result.ok) {
          if (result.reason === 'unverified_email') {
            setErrorMsg(t.auth.emailStillUnverified);
          } else if (result.reason === 'not_authorized_locked') {
            setErrorMsg(t.auth.adminSignInNotAuthorizedLocked);
          } else {
            setErrorMsg(t.auth.adminSignInNotAuthorized);
          }
          return;
        }

        setMode('welcome');
        if (onAuthComplete) {
          onAuthComplete();
        }
      } catch (err) {
        setErrorMsg(mapAuthError(err));
      } finally {
        setActionBusy(false);
      }
      return;
    }

    if (auth.currentUser && !canSignOut) {
      return;
    }

    onRegistrationFlowChange?.(false);
    setActionBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (!cred.user.emailVerified) {
        onRegistrationFlowChange?.(true);
        await sendEmailVerification(cred.user);
        setMode('welcome');
        setInfoMsg(t.auth.verifyEmailBody);
        return;
      }

      const access = await checkExistingAccountAccess(cred.user.uid, cred.user.email || cleanEmail);
      if (!access.hasAccount) {
        await purgeOrSignOutUser(cred.user);
        rejectUnregisteredSignIn(cleanEmail);
        return;
      }

      setMode('welcome');
      if (onAuthComplete) {
        onAuthComplete();
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResendVerification() {
    if (!firebaseUser) return;
    clearMessages();
    setActionBusy(true);
    try {
      await sendEmailVerification(firebaseUser);
      setInfoMsg(t.auth.emailResentSuccess);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRefreshVerification() {
    if (!firebaseUser) return;
    clearMessages();
    setActionBusy(true);
    try {
      let verified = false;
      if (onRefreshAuth) {
        verified = await onRefreshAuth();
      } else {
        await firebaseUser.reload();
        await firebaseUser.getIdToken(true);
        verified = firebaseUser.emailVerified;
      }
      if (!verified) {
        setErrorMsg(t.auth.emailStillUnverified);
        return;
      }

      const current = auth.currentUser || firebaseUser;
      const access = await checkExistingAccountAccess(current.uid, current.email || '');
      if (!access.hasUserProfile && !access.isBootstrappedSuperAdmin && !access.hasActiveAdmin && !access.hasPendingInvite) {
        const resolvedName = (
          pendingRegName.trim() ||
          fullName.trim() ||
          current.displayName?.trim() ||
          ''
        ).slice(0, 120);
        if (resolvedName) {
          await registerUserProfile({
            uid: current.uid,
            email: current.email || email,
            fullName: resolvedName,
            authProvider: getProviderFromFirebaseUser(current),
            language,
          });
          await finalizeRecreatedAccount(current, current.email || email);
        }
        return;
      }

      onRegistrationFlowChange?.(false);
      setPendingRegName('');
      if (onAuthComplete) {
        onAuthComplete();
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCompleteProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    clearMessages();

    const cleanName = fullName.trim();
    if (!cleanName || cleanName.length > 120) {
      setErrorMsg(t.auth.validationName);
      return;
    }

    setActionBusy(true);
    try {
      await registerUserProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        fullName: cleanName,
        authProvider: getProviderFromFirebaseUser(firebaseUser),
        language,
      });
      await finalizeRecreatedAccount(firebaseUser, firebaseUser.email || '');
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveEditedName(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !userProfile) return;
    const cleanName = editedName.trim();
    if (!cleanName || cleanName.length > 120) {
      setErrorMsg(t.auth.validationName);
      return;
    }
    clearMessages();
    setActionBusy(true);
    try {
      await updateUserFullName(firebaseUser.uid, cleanName);
      setEditingName(false);
      setInfoMsg(t.auth.nameUpdatedSuccess);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleLinkGoogleToCurrentUser() {
    if (!firebaseUser) return;
    clearMessages();
    setActionBusy(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await linkWithPopup(firebaseUser, provider);
      if (onRefreshAuth) await onRefreshAuth();
      setInfoMsg(t.auth.linkSuccess);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleLinkPasswordToCurrentUser(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !firebaseUser.email) return;
    if (newLinkPassword.length < 8) {
      setErrorMsg(t.auth.validationPassword);
      return;
    }
    clearMessages();
    setActionBusy(true);
    try {
      const cred = EmailAuthProvider.credential(firebaseUser.email, newLinkPassword);
      await linkWithCredential(firebaseUser, cred);
      setNewLinkPassword('');
      setShowAddPassword(false);
      if (onRefreshAuth) await onRefreshAuth();
      setInfoMsg(t.auth.linkSuccess);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setActionBusy(false);
    }
  }

  const inputClass =
    'w-full min-h-[56px] px-5 py-3.5 text-[18px] bg-[#FFFFFF] text-[#0F172A] border border-[#E2E8F0] placeholder:text-[#94A3B8] rounded-[12px] focus:outline-none focus:border-[#3B82F6] focus:ring-4 focus:ring-[#DBEAFE] transition-all';

  const errorBanner = errorMsg ? (
    <div className="mb-5 p-4 rounded-[16px] bg-[#FEE2E2] border border-[#F87171] text-base text-[#B91C1C] space-y-3">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#F87171] shrink-0 mt-0.5" />
        <span>{errorMsg}</span>
      </div>
      {showRecreateCta && (
        <div className="pl-8">
          <button
            type="button"
            onClick={() => {
              clearMessages();
              setPassword('');
              setMode('register');
            }}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-[#FFFFFF] bg-[#B91C1C] hover:bg-[#991B1B] rounded-[12px] transition-colors cursor-pointer"
          >
            {t.auth.recreateAccountCta}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  ) : null;

  const isSuccessInfo = infoMsg === t.auth.accountRecreatedSignInPrompt;
  const infoBanner = infoMsg ? (
    <div
      className={`mb-5 p-4 rounded-[16px] border text-base flex items-start gap-3 ${
        isSuccessInfo
          ? 'bg-[#DCFCE7] border-[#22C55E] text-[#16A34A]'
          : 'bg-[#DBEAFE] border-[#3B82F6]/30 text-[#1D4ED8]'
      }`}
    >
      <CheckCircle2
        className={`w-5 h-5 shrink-0 mt-0.5 ${isSuccessInfo ? 'text-[#22C55E]' : 'text-[#3B82F6]'}`}
      />
      <span>{infoMsg}</span>
    </div>
  ) : null;

  // Case 0: Dedicated Administrator Sign-In
  if (mode === 'admin_signin') {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <button
          type="button"
          onClick={() => {
            setMode('welcome');
            setErrorMsg('');
            setInfoMsg('');
          }}
          className="inline-flex items-center gap-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors mb-5 min-h-[48px]"
        >
          <ArrowLeft className="w-5 h-5" />
          {firebaseUser ? t.auth.backToAccountBtn : t.auth.backToMethodsBtn}
        </button>

        <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-2">
          {t.auth.adminSignInTitle}
        </h2>
        <p className="text-[18px] leading-[28px] text-[#475569] mb-6">
          {t.auth.adminSignInSubtitle}
        </p>

        {errorBanner}
        {infoBanner}

        <button
          type="button"
          disabled={busy}
          onClick={() => handleGoogleSignIn(true)}
          className="w-full min-h-[56px] flex items-center justify-center gap-3 px-6 py-3.5 text-[18px] font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors disabled:opacity-50 mb-5"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          {t.auth.googleBtn}
        </button>

        <div className="flex items-center gap-3 text-base text-[#475569] mb-5">
          <span className="flex-1 h-px bg-[#E2E8F0]" />
          <span>{t.auth.orDivider}</span>
          <span className="flex-1 h-px bg-[#E2E8F0]" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-4">
          <div>
            <label className="block text-base font-semibold text-[#0F172A] mb-2">
              {t.auth.emailLabel}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.emailPlaceholder}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-base font-semibold text-[#0F172A] mb-2">
              {t.auth.passwordLabel}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.auth.passwordPlaceholder}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="skylearn-btn-primary w-full min-h-[64px] px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
          >
            {busy ? t.common.loading : t.auth.signInBtn}
          </button>
        </form>
      </div>
    );
  }

  // Case 1: Signed in, but email is NOT verified
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
          <Mail className="w-7 h-7" />
        </div>
        <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-2">
          {t.auth.verifyEmailTitle}
        </h2>
        <p className="text-[18px] leading-[28px] text-[#475569] mb-4">{t.auth.verifyEmailBody}</p>
        <p className="text-base font-mono-num text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-[12px] px-4 py-3 mb-6 break-all">
          {firebaseUser.email}
        </p>

        {errorBanner}
        {infoBanner}

        <div className="space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleRefreshVerification}
            className="skylearn-btn-primary w-full min-h-[64px] inline-flex items-center justify-center gap-2.5 px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
          >
            <RefreshCw className="w-5 h-5" />
            {t.auth.refreshVerificationBtn}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleResendVerification}
            className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors disabled:opacity-50"
          >
            {t.auth.resendEmailBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setInfoMsg('');
              setMode('admin_signin');
            }}
            className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 px-4 py-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors"
          >
            <ShieldCheck className="w-5 h-5" />
            {t.auth.adminSignInBtn}
          </button>
        </div>
      </div>
    );
  }

  // Case 2: Signed in & email verified during active registration (or admin without voter profile)
  if (firebaseUser && !userProfile && (isRegistrationFlow || pendingRegName.trim().length > 0 || canSignOut)) {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
          <UserCheck className="w-7 h-7" />
        </div>
        <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-2">
          {t.auth.completeProfileTitle}
        </h2>
        <p className="text-[18px] leading-[28px] text-[#475569] mb-6">{t.auth.completeProfileBody}</p>

        {errorBanner}
        {infoBanner}

        <form onSubmit={handleCompleteProfile} className="space-y-5">
          <div>
            <label className="block text-base font-semibold text-[#0F172A] mb-2">
              {t.auth.fullNameLabel}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t.auth.fullNamePlaceholder}
              className={inputClass}
            />
          </div>

          <div className="text-base text-[#475569]">
            {t.auth.emailLabel}:{' '}
            <span className="font-mono-num font-semibold text-[#0F172A]">{firebaseUser.email}</span>
          </div>

          <div className="flex flex-col gap-3 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="skylearn-btn-primary w-full min-h-[64px] px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
            >
              {busy ? t.common.saving : t.auth.saveProfileBtn}
            </button>
            {canSignOut && onSignOut && (
              <button
                type="button"
                onClick={() => onSignOut()}
                className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-[#475569] hover:text-[#0F172A] rounded-[16px] transition-colors"
              >
                <LogOut className="w-5 h-5" />
                {t.nav.signOut}
              </button>
            )}
            {!canSignOut && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setInfoMsg('');
                  setMode('admin_signin');
                }}
                className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 px-4 py-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors"
              >
                <ShieldCheck className="w-5 h-5" />
                {t.auth.adminSignInBtn}
              </button>
            )}
          </div>
        </form>
      </div>
    );
  }

  // Case 3: Registered & email-verified voter account view
  if (firebaseUser && userProfile) {
    const isDisabled = userProfile.status === 'disabled';
    const hasGoogleLinked = firebaseUser.providerData.some((p) => p.providerId === 'google.com');
    const hasPasswordLinked = firebaseUser.providerData.some((p) => p.providerId === 'password');
    const voterGmail = userProfile.email || firebaseUser.email || '';

    // Correlate legacy participations cast before voting_history receipts were enabled
    const recordedVotesByElection = new Map<string, number>();
    for (const rec of votingHistory) {
      const prev = recordedVotesByElection.get(rec.electionId) ?? 0;
      recordedVotesByElection.set(rec.electionId, prev + rec.votedCandidates.length);
    }
    const electionMap = new Map<string, ElectionRecord>();
    for (const el of elections) {
      electionMap.set(el.id, el);
    }
    const unmatchedLegacyEntries = legacyParticipations
      .map((part) => {
        const recorded = recordedVotesByElection.get(part.electionId) ?? 0;
        const missingVotes = part.voteCount - recorded;
        if (missingVotes <= 0) return null;
        return {
          part,
          missingVotes,
          election: electionMap.get(part.electionId) ?? null,
        };
      })
      .filter(
        (
          item
        ): item is {
          part: ParticipationRecord;
          missingVotes: number;
          election: ElectionRecord | null;
        } => Boolean(item)
      );

    const totalHistoryCount = votingHistory.length + unmatchedLegacyEntries.length;

    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-2xl mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        {/* Account Section Tabs */}
        <div
          role="tablist"
          aria-label={t.nav.account}
          className="bg-[#F1F5F9] border border-[#E2E8F0] p-1.5 rounded-[18px] grid grid-cols-2 gap-1.5 mb-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={accountTab === 'profile'}
            onClick={() => setAccountTab('profile')}
            className={`min-h-[48px] px-4 py-2.5 rounded-[14px] inline-flex items-center justify-center gap-2 text-base font-semibold transition-all ${
              accountTab === 'profile'
                ? 'bg-[#3B82F6] text-[#FFFFFF] shadow-sm'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <UserCheck className="w-5 h-5 shrink-0" />
            <span className="truncate">{t.votingHistory.tabProfile}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountTab === 'history'}
            onClick={() => setAccountTab('history')}
            className={`min-h-[48px] px-4 py-2.5 rounded-[14px] inline-flex items-center justify-center gap-2 text-base font-semibold transition-all ${
              accountTab === 'history'
                ? 'bg-[#3B82F6] text-[#FFFFFF] shadow-sm'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <History className="w-5 h-5 shrink-0" />
            <span className="truncate">{t.votingHistory.tabHistory}</span>
            {totalHistoryCount > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold font-mono-num ${
                  accountTab === 'history'
                    ? 'bg-[#FFFFFF]/20 text-[#FFFFFF]'
                    : 'bg-[#DBEAFE] text-[#1D4ED8]'
                }`}
              >
                {totalHistoryCount}
              </span>
            )}
          </button>
        </div>

        {isDisabled ? (
          <div className="p-4 rounded-[16px] bg-[#FEE2E2] border border-[#F87171] mb-6 flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-[#F87171] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-[#B91C1C]">{t.auth.accountDisabledTitle}</h3>
              <p className="text-base text-[#B91C1C] mt-1">{t.auth.accountDisabledBody}</p>
            </div>
          </div>
        ) : null}

        {accountTab === 'profile' ? (
          <>
            {errorBanner}
            {infoMsg && (
              <div className="mb-5 p-4 rounded-[16px] bg-[#DCFCE7] border border-[#22C55E] text-base text-[#16A34A] flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <div className="mb-6">
              {editingName ? (
                <form onSubmit={handleSaveEditedName} className="space-y-3 mb-3">
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    className={inputClass}
                  />
                  <div className="flex gap-3">
                    <button
                      type="submit"
                      disabled={busy}
                      className="skylearn-btn-primary min-h-[56px] px-6 py-3 text-base font-semibold disabled:opacity-50"
                    >
                      {t.auth.saveNameBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      className="min-h-[56px] px-5 py-3 text-base font-semibold text-[#475569] hover:text-[#0F172A] rounded-[16px]"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] truncate">
                    {userProfile.fullName}
                  </h2>
                  {!isDisabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditedName(userProfile.fullName);
                        setEditingName(true);
                      }}
                      className="min-h-[44px] inline-flex items-center gap-1.5 text-base font-semibold text-[#3B82F6] hover:text-[#1D4ED8] hover:underline shrink-0"
                    >
                      <Pencil className="w-4 h-4" />
                      {t.auth.editNameBtn}
                    </button>
                  )}
                </div>
              )}
              <p className="text-base text-[#475569] mt-1 break-all font-mono-num">{voterGmail}</p>
            </div>

            <div className="border-t border-b border-[#E2E8F0] py-5 mb-6 space-y-3.5 text-base text-[#475569]">
              <div className="inline-flex items-center gap-2 text-[#16A34A] font-semibold bg-[#DCFCE7] px-3.5 py-1.5 rounded-full">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0" />
                <span>{t.auth.emailVerifiedBadge}</span>
              </div>
              <div className="flex items-center gap-2.5 text-[#0F172A]">
                <ShieldCheck className="w-5 h-5 text-[#3B82F6] shrink-0" />
                <span>
                  {t.auth.linkedMethodsLabel}:{' '}
                  {[
                    hasGoogleLinked ? t.auth.providerGoogle : null,
                    hasPasswordLinked ? t.auth.providerPassword : null,
                  ]
                    .filter(Boolean)
                    .join(' + ') ||
                    (userProfile.authProvider === 'google'
                      ? t.auth.providerGoogle
                      : t.auth.providerPassword)}
                </span>
              </div>

              {!isDisabled && !hasGoogleLinked && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLinkGoogleToCurrentUser}
                  className="mt-1 min-h-[44px] inline-flex items-center gap-2 text-base font-semibold text-[#3B82F6] hover:underline"
                >
                  <Link2 className="w-4 h-4" />
                  {t.auth.linkGoogleBtn}
                </button>
              )}

              {!isDisabled && !hasPasswordLinked && !showAddPassword && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPassword(true);
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className="mt-1 min-h-[44px] inline-flex items-center gap-2 text-base font-semibold text-[#3B82F6] hover:underline"
                >
                  <Link2 className="w-4 h-4" />
                  {t.auth.addPasswordBtn}
                </button>
              )}

              {!isDisabled && !hasPasswordLinked && showAddPassword && (
                <form onSubmit={handleLinkPasswordToCurrentUser} className="pt-2 space-y-3">
                  <label className="block text-base font-semibold text-[#0F172A]">
                    {t.auth.addPasswordTitle}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newLinkPassword}
                    onChange={(e) => setNewLinkPassword(e.target.value)}
                    placeholder={t.auth.passwordPlaceholder}
                    className={inputClass}
                  />
                  <div className="flex gap-3">
                    <button
                      type="submit"
                      disabled={busy}
                      className="skylearn-btn-primary min-h-[56px] px-5 py-2.5 text-base font-semibold disabled:opacity-50"
                    >
                      {t.auth.saveNameBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddPassword(false);
                        setNewLinkPassword('');
                      }}
                      className="min-h-[56px] px-4 py-2.5 text-base font-semibold text-[#475569] hover:text-[#0F172A]"
                    >
                      {t.common.cancel}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="space-y-3">
              {!isDisabled && onAuthComplete && (
                <button
                  type="button"
                  onClick={onAuthComplete}
                  className="skylearn-btn-primary w-full min-h-[64px] inline-flex items-center justify-center gap-2.5 px-8 py-4 text-[20px] font-semibold"
                >
                  {t.auth.goToElectionsBtn}
                  <ArrowRight className="w-5 h-5" />
                </button>
              )}
              {canSignOut && onSignOut && (
                <button
                  type="button"
                  onClick={() => onSignOut()}
                  className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors"
                >
                  <LogOut className="w-5 h-5" />
                  {t.nav.signOut}
                </button>
              )}
              {!canSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setInfoMsg('');
                    setMode('admin_signin');
                  }}
                  className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 px-4 py-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors"
                >
                  <ShieldCheck className="w-5 h-5" />
                  {t.auth.adminSignInBtn}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <div>
              <h2 className="font-display text-[28px] leading-[36px] font-bold text-[#0F172A]">
                {t.votingHistory.sectionTitle}
              </h2>
              <p className="text-base text-[#475569] mt-1">{t.votingHistory.sectionSubtitle}</p>
            </div>

            {/* Summary Strip: Voter Gmail + Total Records */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[18px] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#475569] mb-1">
                  <Mail className="w-4 h-4 text-[#3B82F6]" />
                  <span>{t.votingHistory.voterGmailLabel}</span>
                </div>
                <p className="text-base font-semibold text-[#0F172A] break-all font-mono-num">
                  {voterGmail}
                </p>
              </div>
              <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[18px] p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#475569] mb-1">
                  <Vote className="w-4 h-4 text-[#3B82F6]" />
                  <span>{t.votingHistory.totalBallotsLabel}</span>
                </div>
                <p className="text-2xl font-bold text-[#0F172A] font-mono-num">
                  {totalHistoryCount}
                </p>
              </div>
            </div>

            {/* Owner-Only Privacy Banner */}
            <div className="p-4 rounded-[16px] bg-[#DBEAFE]/60 border border-[#BFDBFE] text-sm text-[#1E40AF] flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#3B82F6] shrink-0 mt-0.5" />
              <span>{t.votingHistory.privacyNotice}</span>
            </div>

            {historyLoading ? (
              <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[20px] p-8 text-center text-base text-[#475569]">
                {t.common.loading}
              </div>
            ) : totalHistoryCount === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[24px] p-8 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mx-auto">
                  <History className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-bold text-[#0F172A]">{t.votingHistory.emptyTitle}</h3>
                  <p className="text-base text-[#475569] max-w-md mx-auto">
                    {t.votingHistory.emptyBody}
                  </p>
                </div>
                {!isDisabled && onAuthComplete && (
                  <button
                    type="button"
                    onClick={onAuthComplete}
                    className="skylearn-btn-primary min-h-[52px] inline-flex items-center justify-center gap-2 px-6 py-3 text-base font-semibold"
                  >
                    {t.auth.goToElectionsBtn}
                    <ArrowRight className="w-5 h-5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {votingHistory.map((record) => {
                  const electionTitle =
                    language === 'my'
                      ? record.electionTitleMy || record.electionTitleEn
                      : record.electionTitleEn || record.electionTitleMy;
                  return (
                    <article
                      key={record.historyId}
                      className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[20px] p-5 space-y-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                            {t.votingHistory.electionLabel}
                          </span>
                          <h3 className="text-lg font-bold text-[#0F172A] mt-0.5 break-words">
                            {electionTitle}
                          </h3>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#DBEAFE] text-[#1D4ED8]">
                            {record.votingMode === 'category'
                              ? t.voting.categoryModeBadge
                              : t.voting.simpleModeBadge}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[#475569] font-mono-num">
                            <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                            {formatHistoryDate(record.castAt, language)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[14px] px-4 py-3">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-[#475569]">
                            {t.votingHistory.voterGmailLabel}
                          </span>
                          <span className="block text-base font-medium text-[#0F172A] mt-0.5 break-all font-mono-num">
                            {record.voterEmail}
                          </span>
                        </div>

                        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[14px] px-4 py-3 space-y-2">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-[#475569]">
                            {t.votingHistory.votedPersonLabel}
                          </span>
                          <ul className="space-y-2">
                            {record.votedCandidates.map((cand, idx) => {
                              const candName =
                                language === 'my'
                                  ? cand.candidateNameMy || cand.candidateNameEn
                                  : cand.candidateNameEn || cand.candidateNameMy;
                              const catName =
                                language === 'my'
                                  ? cand.categoryNameMy || cand.categoryNameEn
                                  : cand.categoryNameEn || cand.categoryNameMy;
                              return (
                                <li
                                  key={`${record.historyId}_${cand.candidateId}_${idx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-[12px] px-3.5 py-2.5"
                                >
                                  <span className="inline-flex items-center gap-2 text-base font-semibold text-[#0F172A]">
                                    <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                                    {candName}
                                  </span>
                                  {catName && (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569]">
                                      {catName}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>
                    </article>
                  );
                })}

                {unmatchedLegacyEntries.map(({ part, missingVotes, election }) => {
                  const electionTitle = election
                    ? language === 'my'
                      ? election.titleMy || election.titleEn
                      : election.titleEn || election.titleMy
                    : part.electionId;
                  return (
                    <article
                      key={`legacy_${part.electionId}`}
                      className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[20px] p-5 space-y-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E8F0] pb-3.5">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
                            {t.votingHistory.electionLabel}
                          </span>
                          <h3 className="text-lg font-bold text-[#0F172A] mt-0.5 break-words">
                            {electionTitle}
                          </h3>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569]">
                            {t.votingHistory.legacyBallotBadge}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[#475569] font-mono-num">
                            <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
                            {formatHistoryDate(part.updatedAt, language)}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[14px] px-4 py-3">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-[#475569]">
                            {t.votingHistory.voterGmailLabel}
                          </span>
                          <span className="block text-base font-medium text-[#0F172A] mt-0.5 break-all font-mono-num">
                            {voterGmail}
                          </span>
                        </div>

                        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[14px] px-4 py-3">
                          <span className="block text-xs font-semibold uppercase tracking-wide text-[#475569]">
                            {t.votingHistory.votedPersonLabel}
                          </span>
                          <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                            <span className="inline-flex items-center gap-2 text-base font-medium text-[#475569]">
                              <ShieldCheck className="w-4 h-4 text-[#3B82F6] shrink-0" />
                              {t.votingHistory.legacyVotedPersonNote}
                            </span>
                            <span className="text-xs font-semibold text-[#475569] font-mono-num">
                              {t.votingHistory.legacyVotesCountLabel}: {missingVotes}
                            </span>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Case 3b: Signed-in user awaiting profile load or stale-session cleanup never falls through to public Sign-In/Register
  if (firebaseUser) {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-8 max-w-lg mx-auto text-center shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <p className="text-base font-semibold text-[#475569]">{t.common.loading}</p>
      </div>
    );
  }

  // Case 4: Link Google credential to existing Email/Password account
  if (mode === 'link_google') {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
          <Link2 className="w-7 h-7" />
        </div>
        <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-2">
          {t.auth.linkAccountTitle}
        </h2>
        <p className="text-[18px] leading-[28px] text-[#475569] mb-4">
          {t.auth.linkGoogleToPasswordBody}
        </p>
        <p className="text-base font-mono-num text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-[12px] px-4 py-3 mb-6 break-all">
          {pendingLinkEmail}
        </p>

        {errorBanner}

        <form onSubmit={handleLinkGoogleSubmit} className="space-y-4">
          <div>
            <label className="block text-base font-semibold text-[#0F172A] mb-2">
              {t.auth.passwordLabel}
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.auth.passwordPlaceholder}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="skylearn-btn-primary w-full min-h-[64px] px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
          >
            {busy ? t.common.loading : t.auth.linkAndContinueBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingLinkCred(null);
              setPendingLinkEmail('');
              setMode('welcome');
              setErrorMsg('');
            }}
            className="w-full min-h-[56px] text-base font-semibold text-[#475569] hover:text-[#0F172A] transition-colors"
          >
            {t.auth.backToMethodsBtn}
          </button>
        </form>
      </div>
    );
  }

  // Case 5: Password Reset View
  if (mode === 'reset') {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <div className="w-14 h-14 rounded-2xl bg-[#DBEAFE] border border-[#E2E8F0] text-[#3B82F6] flex items-center justify-center mb-5">
          <KeyRound className="w-7 h-7" />
        </div>
        <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-2">
          {t.auth.resetPasswordTitle}
        </h2>
        <p className="text-[18px] leading-[28px] text-[#475569] mb-6">{t.auth.resetPasswordSubtitle}</p>

        {errorBanner}
        {infoMsg && (
          <div className="mb-5 p-4 rounded-[16px] bg-[#DCFCE7] border border-[#22C55E] text-base text-[#16A34A] flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-4">
          <div>
            <label className="block text-base font-semibold text-[#0F172A] mb-2">
              {t.auth.emailLabel}
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.auth.emailPlaceholder}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="skylearn-btn-primary w-full min-h-[64px] px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
          >
            {busy ? t.common.loading : t.auth.sendResetEmailBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className="w-full min-h-[56px] text-base font-semibold text-[#475569] hover:text-[#0F172A] transition-colors"
          >
            {t.auth.backToSignInBtn}
          </button>
        </form>
      </div>
    );
  }

  // Case 6: Clean Welcome Choice Screen
  if (mode === 'welcome') {
    return (
      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
        <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-2">
          {t.auth.welcomeTitle}
        </h2>
        <p className="text-[18px] leading-[28px] text-[#475569] mb-6">{t.auth.welcomeTagline}</p>

        {errorBanner}
        {infoBanner}

        <div className="space-y-3.5 mb-6">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleGoogleSignIn(false)}
            className="w-full min-h-[56px] flex items-center justify-center gap-3 px-6 py-3.5 text-[18px] font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors disabled:opacity-50"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {t.auth.googleSignInBtn}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode('signin');
              clearMessages();
            }}
            className="skylearn-btn-primary w-full min-h-[64px] flex items-center justify-center gap-3 px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
          >
            <Mail className="w-5 h-5 shrink-0" />
            {t.auth.continueEmailBtn}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-base mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              clearMessages();
            }}
            className="font-semibold text-[#3B82F6] hover:underline py-2 min-h-[44px]"
          >
            {t.auth.tabRegister}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('reset');
              setErrorMsg('');
              setInfoMsg('');
            }}
            className="font-medium text-[#475569] hover:text-[#0F172A] py-2 min-h-[44px]"
          >
            {t.auth.forgotPasswordLink}
          </button>
        </div>

        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-[16px] p-5 space-y-3">
          <div className="flex items-start gap-3 text-base text-[#475569] leading-relaxed">
            <Lock className="w-5 h-5 text-[#3B82F6] shrink-0 mt-1" />
            <p>{t.auth.privacyNotice}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base pl-8">
            <Link href="/terms" className="text-[#475569] hover:text-[#0F172A] hover:underline">
              {t.nav.termsOfService}
            </Link>
          </div>
        </div>

        {onBackToElections && (
          <button
            type="button"
            onClick={onBackToElections}
            className="mt-5 w-full min-h-[56px] inline-flex items-center justify-center gap-2 text-base font-semibold text-[#475569] hover:text-[#0F172A] transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
            {t.auth.backToElectionsBtn}
          </button>
        )}
      </div>
    );
  }

  // Case 7: Sign In / Create Account View (Google + Email & Password)
  return (
    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-[28px] p-6 sm:p-8 max-w-lg mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
      <button
        type="button"
        onClick={() => {
          setMode('welcome');
          clearMessages();
          onRegistrationFlowChange?.(false);
        }}
        className="inline-flex items-center gap-2 text-base font-semibold text-[#475569] hover:text-[#3B82F6] transition-colors mb-5 min-h-[48px]"
      >
        <ArrowLeft className="w-5 h-5" />
        {t.auth.backToMethodsBtn}
      </button>

      <h2 className="font-display text-[32px] leading-[40px] font-bold text-[#0F172A] mb-1.5">
        {t.auth.welcomeTitle}
      </h2>
      <p className="text-[18px] leading-[28px] text-[#475569] mb-5">{t.auth.subtitle}</p>

      <div className="flex items-center gap-1.5 p-1.5 bg-[#F1F5F9] border border-[#E2E8F0] rounded-[14px] mb-6">
        <button
          type="button"
          onClick={() => {
            setMode('signin');
            clearMessages();
            onRegistrationFlowChange?.(false);
          }}
          className={`flex-1 min-h-[48px] px-4 py-2 text-base font-semibold rounded-[10px] transition-colors ${
            mode === 'signin'
              ? 'bg-[#3B82F6] text-white shadow-sm'
              : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
          }`}
        >
          {t.auth.tabSignIn}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            clearMessages();
          }}
          className={`flex-1 min-h-[48px] px-4 py-2 text-base font-semibold rounded-[10px] transition-colors ${
            mode === 'register'
              ? 'bg-[#3B82F6] text-white shadow-sm'
              : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#FFFFFF]'
          }`}
        >
          {t.auth.tabRegister}
        </button>
      </div>

      {errorBanner}
      {infoBanner}

      <button
        type="button"
        disabled={busy}
        onClick={() =>
          mode === 'register' ? handleGoogleCreateAccount() : handleGoogleSignIn(false)
        }
        className="w-full min-h-[56px] flex items-center justify-center gap-3 px-6 py-3.5 text-[18px] font-semibold text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-[16px] transition-colors disabled:opacity-50 mb-5"
      >
        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        {mode === 'register' ? t.auth.googleCreateAccountBtn : t.auth.googleSignInBtn}
      </button>

      <div className="flex items-center gap-3 text-base text-[#475569] mb-5">
        <span className="flex-1 h-px bg-[#E2E8F0]" />
        <span>{t.auth.orDivider}</span>
        <span className="flex-1 h-px bg-[#E2E8F0]" />
      </div>

      <form onSubmit={handleEmailSubmit} className="space-y-4">
        {mode === 'register' && (
          <div>
            <label className="block text-base font-semibold text-[#0F172A] mb-2">
              {t.auth.fullNameLabel}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={t.auth.fullNamePlaceholder}
              className={inputClass}
            />
          </div>
        )}
        <div>
          <label className="block text-base font-semibold text-[#0F172A] mb-2">
            {t.auth.emailLabel}
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t.auth.emailPlaceholder}
            className={inputClass}
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-base font-semibold text-[#0F172A]">
              {t.auth.passwordLabel}
            </label>
            {mode === 'signin' && (
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className="text-base font-semibold text-[#3B82F6] hover:underline"
              >
                {t.auth.forgotPasswordLink}
              </button>
            )}
          </div>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t.auth.passwordPlaceholder}
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="skylearn-btn-primary w-full min-h-[64px] px-8 py-4 text-[20px] font-semibold disabled:opacity-50"
        >
          {busy
            ? t.common.loading
            : mode === 'register'
            ? t.auth.registerBtn
            : t.auth.signInBtn}
        </button>
      </form>

      <p className="mt-6 text-base text-[#475569] leading-relaxed">{t.auth.privacyNotice}</p>
    </div>
  );
}
