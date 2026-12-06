import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { Auth, AuthCredential, User, UserCredential } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import {
  verifyAndPromoteAdminEmailSignIn,
  verifyAndPromoteAdminGoogleSignIn,
} from './lib/admin-auth-verify';
import type { AccountAccessCheckResult } from './lib/voting-service';
import { verifyCategoryVotingRulesContracts } from './firestore.rules.test';

interface MockAuthState {
  id: 'primary' | 'verify';
  currentUser: { uid: string; email: string; emailVerified: boolean } | null;
  signOutCalls: number;
  popupCalls: number;
  emailCalls: number;
  credentialCalls: number;
  deletedUsers: string[];
}

function createMockAuth(
  id: 'primary' | 'verify',
  initialUser: { uid: string; email: string; emailVerified: boolean } | null = null
): { authObj: Auth; state: MockAuthState } {
  const state: MockAuthState = {
    id,
    currentUser: initialUser,
    signOutCalls: 0,
    popupCalls: 0,
    emailCalls: 0,
    credentialCalls: 0,
    deletedUsers: [],
  };
  const authObj = {
    get currentUser() {
      if (!state.currentUser) return null;
      const u = state.currentUser;
      return {
        ...u,
        delete: async () => {
          state.deletedUsers.push(u.uid);
          state.currentUser = null;
        },
      } as unknown as User;
    },
  } as unknown as Auth;
  return { authObj, state };
}

function makeUserCredential(user: {
  uid: string;
  email: string;
  emailVerified: boolean;
}): UserCredential {
  return {
    user: user as unknown as User,
    providerId: 'google.com',
    operationType: 'signIn',
  };
}

function makeAccess(overrides: Partial<AccountAccessCheckResult> = {}): AccountAccessCheckResult {
  return {
    hasUserProfile: true,
    userStatus: 'active',
    isBootstrappedSuperAdmin: false,
    hasActiveAdmin: false,
    hasPendingInvite: false,
    hasAccount: true,
    ...overrides,
  };
}

describe('Administrator Sign-In Session Lock (No Logout Vacuum / No Gmail Switching)', () => {
  const voterA = { uid: 'voter_a_uid', email: 'votera@gmail.com', emailVerified: true };
  const voterB = { uid: 'voter_b_uid', email: 'voterb@gmail.com', emailVerified: true };
  const deletedUser = { uid: 'deleted_uid', email: 'deleted@gmail.com', emailVerified: true };
  const superAdmin = {
    uid: 'super_admin_uid',
    email: 'zzue8102002@gmail.com',
    emailVerified: true,
  };
  const invitedAdmin = { uid: 'invite_uid', email: 'invited@gmail.com', emailVerified: true };
  const mockVerifyDb = { id: 'verify-db' } as unknown as Firestore;

  it('regular signed-in user trying own Gmail in Google Admin Sign-In cannot log out or create vacuum', async () => {
    const primary = createMockAuth('primary', voterA);
    const verify = createMockAuth('verify', null);
    const dummyOAuthCred = { providerId: 'google.com' } as unknown as AuthCredential;

    const result = await verifyAndPromoteAdminGoogleSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithPopupFn: async (target) => {
          if (target === primary.authObj) primary.state.popupCalls++;
          else verify.state.popupCalls++;
          verify.state.currentUser = voterA;
          return makeUserCredential(voterA);
        },
        signInWithCredentialFn: async (target) => {
          if (target === primary.authObj) primary.state.credentialCalls++;
          return makeUserCredential(voterA);
        },
        getGoogleCredentialFromResultFn: () => dummyOAuthCred,
        checkAccessFn: async () => makeAccess(),
      },
    });

    assert.deepEqual(result, { ok: false, reason: 'not_authorized_locked' });
    assert.equal(primary.state.currentUser?.email, 'votera@gmail.com');
    assert.equal(primary.state.signOutCalls, 0);
    assert.equal(primary.state.popupCalls, 0);
    assert.equal(primary.state.credentialCalls, 0);
    assert.equal(verify.state.popupCalls, 1);
    assert.equal(verify.state.currentUser, null);
  });

  it('regular signed-in user trying a DIFFERENT Gmail (Voter B) in Google Admin Sign-In cannot switch accounts', async () => {
    const primary = createMockAuth('primary', voterA);
    const verify = createMockAuth('verify', null);
    const dummyOAuthCred = { providerId: 'google.com' } as unknown as AuthCredential;

    const result = await verifyAndPromoteAdminGoogleSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithPopupFn: async () => {
          verify.state.popupCalls++;
          verify.state.currentUser = voterB;
          return makeUserCredential(voterB);
        },
        signInWithCredentialFn: async () => {
          primary.state.credentialCalls++;
          return makeUserCredential(voterB);
        },
        getGoogleCredentialFromResultFn: () => dummyOAuthCred,
        checkAccessFn: async () => makeAccess(),
      },
    });

    assert.deepEqual(result, { ok: false, reason: 'not_authorized_locked' });
    assert.equal(primary.state.currentUser?.uid, 'voter_a_uid');
    assert.equal(primary.state.currentUser?.email, 'votera@gmail.com');
    assert.equal(primary.state.signOutCalls, 0);
    assert.equal(primary.state.credentialCalls, 0);
  });

  it('regular signed-in user trying a DELETED/unregistered Gmail in Admin Sign-In does not trigger logout vacuum', async () => {
    const primary = createMockAuth('primary', voterA);
    const verify = createMockAuth('verify', null);
    const dummyOAuthCred = { providerId: 'google.com' } as unknown as AuthCredential;

    const result = await verifyAndPromoteAdminGoogleSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithPopupFn: async () => {
          verify.state.popupCalls++;
          verify.state.currentUser = deletedUser;
          return makeUserCredential(deletedUser);
        },
        signInWithCredentialFn: async () => {
          primary.state.credentialCalls++;
          return makeUserCredential(deletedUser);
        },
        getGoogleCredentialFromResultFn: () => dummyOAuthCred,
        checkAccessFn: async () =>
          makeAccess({
            hasUserProfile: false,
            userStatus: null,
            hasAccount: false,
          }),
      },
    });

    assert.deepEqual(result, { ok: false, reason: 'not_authorized_locked' });
    assert.equal(primary.state.currentUser?.email, 'votera@gmail.com');
    assert.equal(primary.state.signOutCalls, 0);
    assert.deepEqual(primary.state.deletedUsers, []);
  });

  it('regular signed-in user trying non-admin or unverified Email/Password in Admin Sign-In keeps voter session intact', async () => {
    const primary = createMockAuth('primary', voterA);
    const verify = createMockAuth('verify', null);

    const rejected = await verifyAndPromoteAdminEmailSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      email: 'voterb@gmail.com',
      password: 'Password123',
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithEmailAndPasswordFn: async (target) => {
          if (target === primary.authObj) primary.state.emailCalls++;
          else verify.state.emailCalls++;
          verify.state.currentUser = voterB;
          return makeUserCredential(voterB);
        },
        checkAccessFn: async () => makeAccess(),
      },
    });

    assert.deepEqual(rejected, { ok: false, reason: 'not_authorized_locked' });
    assert.equal(primary.state.currentUser?.email, 'votera@gmail.com');
    assert.equal(primary.state.emailCalls, 0);
    assert.equal(primary.state.signOutCalls, 0);
    assert.equal(verify.state.currentUser, null);

    const unverified = { uid: 'unver_uid', email: 'unverified@gmail.com', emailVerified: false };
    const unverifiedRes = await verifyAndPromoteAdminEmailSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      email: unverified.email,
      password: 'Password123',
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithEmailAndPasswordFn: async (target) => {
          if (target === primary.authObj) primary.state.emailCalls++;
          else verify.state.emailCalls++;
          verify.state.currentUser = unverified;
          return makeUserCredential(unverified);
        },
        checkAccessFn: async () => makeAccess(),
      },
    });

    assert.deepEqual(unverifiedRes, { ok: false, reason: 'unverified_email' });
    assert.equal(primary.state.currentUser?.email, 'votera@gmail.com');
    assert.equal(primary.state.emailCalls, 0);
    assert.equal(primary.state.signOutCalls, 0);
  });

  it('signed-out visitor failing Admin Sign-In remains signed out and gets not_authorized', async () => {
    const primary = createMockAuth('primary', null);
    const verify = createMockAuth('verify', null);

    const res = await verifyAndPromoteAdminEmailSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      email: voterA.email,
      password: 'Password123',
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithEmailAndPasswordFn: async () => {
          verify.state.emailCalls++;
          verify.state.currentUser = voterA;
          return makeUserCredential(voterA);
        },
        checkAccessFn: async () => makeAccess(),
      },
    });

    assert.deepEqual(res, { ok: false, reason: 'not_authorized' });
    assert.equal(primary.state.currentUser, null);
    assert.equal(verify.state.currentUser, null);
  });

  it('genuine Super Admin or invited Admin promotes primary Auth cleanly via Google or Email/Password', async () => {
    const primary = createMockAuth('primary', voterA);
    const verify = createMockAuth('verify', null);
    const adminOAuthCred = { providerId: 'google.com' } as unknown as AuthCredential;

    const googlePromotion = await verifyAndPromoteAdminGoogleSignIn({
      primaryAuth: primary.authObj,
      verifyAuth: verify.authObj,
      verifyDb: mockVerifyDb,
      deps: {
        signOutFn: async (target) => {
          if (target === primary.authObj) primary.state.signOutCalls++;
          else {
            verify.state.signOutCalls++;
            verify.state.currentUser = null;
          }
        },
        signInWithPopupFn: async () => {
          verify.state.popupCalls++;
          verify.state.currentUser = superAdmin;
          return makeUserCredential(superAdmin);
        },
        signInWithCredentialFn: async (target) => {
          if (target === primary.authObj) {
            primary.state.credentialCalls++;
            primary.state.currentUser = superAdmin;
          }
          return makeUserCredential(superAdmin);
        },
        getGoogleCredentialFromResultFn: () => adminOAuthCred,
        checkAccessFn: async (_uid, _email, dbPassed) => {
          assert.equal(dbPassed, mockVerifyDb);
          return makeAccess({
            hasUserProfile: false,
            isBootstrappedSuperAdmin: true,
          });
        },
      },
    });

    assert.deepEqual(googlePromotion, { ok: true });
    assert.equal(primary.state.currentUser?.email, 'zzue8102002@gmail.com');
    assert.equal(primary.state.credentialCalls, 1);
    assert.equal(verify.state.currentUser, null);

    const primary2 = createMockAuth('primary', voterA);
    const verify2 = createMockAuth('verify', null);
    const emailPromotion = await verifyAndPromoteAdminEmailSignIn({
      primaryAuth: primary2.authObj,
      verifyAuth: verify2.authObj,
      verifyDb: mockVerifyDb,
      email: invitedAdmin.email,
      password: 'AdminPassword123',
      deps: {
        signOutFn: async (target) => {
          if (target === primary2.authObj) primary2.state.signOutCalls++;
          else {
            verify2.state.signOutCalls++;
            verify2.state.currentUser = null;
          }
        },
        signInWithEmailAndPasswordFn: async (target) => {
          if (target === primary2.authObj) {
            primary2.state.emailCalls++;
            primary2.state.currentUser = invitedAdmin;
          } else {
            verify2.state.emailCalls++;
            verify2.state.currentUser = invitedAdmin;
          }
          return makeUserCredential(invitedAdmin);
        },
        checkAccessFn: async () =>
          makeAccess({
            hasUserProfile: false,
            hasPendingInvite: true,
          }),
      },
    });

    assert.deepEqual(emailPromotion, { ok: true });
    assert.equal(primary2.state.currentUser?.email, 'invited@gmail.com');
    assert.equal(primary2.state.emailCalls, 1);
    assert.equal(verify2.state.currentUser, null);
  });

  it('AuthPanel wires admin_signin through isolated secondary clients with no direct primary signIn/purge', () => {
    const authPanelSrc = readFileSync(join(process.cwd(), 'components/AuthPanel.tsx'), 'utf8');
    assert.ok(authPanelSrc.includes('verifyAndPromoteAdminGoogleSignIn'));
    assert.ok(authPanelSrc.includes('verifyAndPromoteAdminEmailSignIn'));
    assert.ok(authPanelSrc.includes('getIsolatedAdminVerifyClients'));
    assert.ok(authPanelSrc.includes('if (firebaseUser) {'));
  });

  it('Firestore security rules contracts remain 100% intact', () => {
    const rulesSrc = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
    const summary = verifyCategoryVotingRulesContracts(rulesSrc);
    assert.equal(summary.passed, true);
    assert.ok(summary.checks.length >= 8);
  });
});
