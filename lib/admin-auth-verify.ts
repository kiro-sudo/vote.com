import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type AuthCredential,
  type UserCredential,
} from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import {
  checkExistingAccountAccess,
  type AccountAccessCheckResult,
} from './voting-service';

export type AdminVerifyFailureReason =
  | 'unverified_google'
  | 'unverified_email'
  | 'not_authorized'
  | 'not_authorized_locked'
  | 'missing_credential';

export type AdminVerifyOutcome =
  | { ok: true }
  | { ok: false; reason: AdminVerifyFailureReason };

export interface AdminVerifyDeps {
  signInWithPopupFn?: (targetAuth: Auth, provider: GoogleAuthProvider) => Promise<UserCredential>;
  signInWithEmailAndPasswordFn?: (
    targetAuth: Auth,
    email: string,
    password: string
  ) => Promise<UserCredential>;
  signInWithCredentialFn?: (targetAuth: Auth, credential: AuthCredential) => Promise<UserCredential>;
  signOutFn?: (targetAuth: Auth) => Promise<void>;
  getGoogleCredentialFromResultFn?: (result: UserCredential) => AuthCredential | null;
  checkAccessFn?: (
    uid: string,
    email: string,
    targetDb: Firestore
  ) => Promise<AccountAccessCheckResult>;
}

function hasAdminPrivilege(access: AccountAccessCheckResult): boolean {
  return (
    access.isBootstrappedSuperAdmin ||
    access.hasActiveAdmin ||
    access.hasPendingInvite
  );
}

/**
 * Verifies Google administrator credentials on an isolated secondary Firebase Auth
 * & Firestore instance (`verifyAuth` / `verifyDb`) so an already signed-in regular
 * voter session on `primaryAuth` is NEVER logged out, deleted, or overwritten by
 * non-admin, deleted, or cross-Gmail attempts.
 */
export async function verifyAndPromoteAdminGoogleSignIn(params: {
  primaryAuth: Auth;
  verifyAuth: Auth;
  verifyDb: Firestore;
  deps?: AdminVerifyDeps;
}): Promise<AdminVerifyOutcome> {
  const { primaryAuth, verifyAuth, verifyDb, deps } = params;
  const doPopup = deps?.signInWithPopupFn ?? signInWithPopup;
  const doCredentialSignIn = deps?.signInWithCredentialFn ?? signInWithCredential;
  const doSignOut = deps?.signOutFn ?? signOut;
  const extractGoogleCred =
    deps?.getGoogleCredentialFromResultFn ?? GoogleAuthProvider.credentialFromResult;
  const checkAccess =
    deps?.checkAccessFn ??
    ((uid: string, email: string, targetDb: Firestore) =>
      checkExistingAccountAccess(uid, email, targetDb));

  await doSignOut(verifyAuth).catch(() => {});
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const cred = await doPopup(verifyAuth, provider);
    if (!cred.user.emailVerified) {
      return { ok: false, reason: 'unverified_google' };
    }

    const access = await checkAccess(cred.user.uid, cred.user.email || '', verifyDb);
    if (!hasAdminPrivilege(access)) {
      return {
        ok: false,
        reason: primaryAuth.currentUser ? 'not_authorized_locked' : 'not_authorized',
      };
    }

    const oauthCred = extractGoogleCred(cred);
    if (!oauthCred) {
      return { ok: false, reason: 'missing_credential' };
    }

    await doSignOut(verifyAuth).catch(() => {});
    await doCredentialSignIn(primaryAuth, oauthCred);
    return { ok: true };
  } finally {
    await doSignOut(verifyAuth).catch(() => {});
  }
}

/**
 * Verifies Email/Password administrator credentials on an isolated secondary Firebase
 * Auth & Firestore instance (`verifyAuth` / `verifyDb`) before touching `primaryAuth`.
 */
export async function verifyAndPromoteAdminEmailSignIn(params: {
  primaryAuth: Auth;
  verifyAuth: Auth;
  verifyDb: Firestore;
  email: string;
  password: string;
  deps?: AdminVerifyDeps;
}): Promise<AdminVerifyOutcome> {
  const { primaryAuth, verifyAuth, verifyDb, email, password, deps } = params;
  const doEmailSignIn = deps?.signInWithEmailAndPasswordFn ?? signInWithEmailAndPassword;
  const doSignOut = deps?.signOutFn ?? signOut;
  const checkAccess =
    deps?.checkAccessFn ??
    ((uid: string, userEmail: string, targetDb: Firestore) =>
      checkExistingAccountAccess(uid, userEmail, targetDb));

  await doSignOut(verifyAuth).catch(() => {});
  try {
    const cred = await doEmailSignIn(verifyAuth, email, password);
    if (!cred.user.emailVerified) {
      return { ok: false, reason: 'unverified_email' };
    }

    const access = await checkAccess(cred.user.uid, cred.user.email || email, verifyDb);
    if (!hasAdminPrivilege(access)) {
      return {
        ok: false,
        reason: primaryAuth.currentUser ? 'not_authorized_locked' : 'not_authorized',
      };
    }

    await doSignOut(verifyAuth).catch(() => {});
    await doEmailSignIn(primaryAuth, email, password);
    return { ok: true };
  } finally {
    await doSignOut(verifyAuth).catch(() => {});
  }
}
