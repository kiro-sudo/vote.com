import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  runTransaction,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  increment,
  serverTimestamp,
  onSnapshot,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { normalizeTelegramUsername } from './config';
import { handleFirestoreError, OperationType } from './firestore-errors';
import { BOOTSTRAPPED_SUPER_ADMIN_EMAIL } from './i18n';
import {
  clampString,
  generateSafeId,
  isValidDocumentId,
  sanitizeImageUrl,
  validateCandidateInput,
  validateElectionInput,
} from './validators';
import {
  FULL_ADMIN_PERMISSIONS,
  type AccountStatus,
  type AdminInviteRecord,
  type AdminPermissions,
  type AdminRecord,
  type AdminRole,
  type AuditLogRecord,
  type AuthProviderKind,
  type CandidateRecord,
  type ElectionCategoryInput,
  type ElectionCategoryRecord,
  type ElectionRecord,
  type ElectionStatus,
  type EligibilityMode,
  type EligibleVoterRecord,
  type IdentityVerificationLevel,
  type Language,
  type ParticipationRecord,
  type SystemSettingsRecord,
  type TallyRecord,
  type UserProfile,
  type VotedCandidateSnapshot,
  type VotingHistoryRecord,
  type VotingMode,
} from './types';

// ---------------------------------------------------------------------------
// Subscriptions & Queries
// ---------------------------------------------------------------------------

export function subscribePublishedElections(
  onData: (elections: ElectionRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'elections';
  const q = query(
    collection(db, path),
    where('isPublished', '==', true),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as ElectionRecord);
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeAllElectionsForAdmin(
  admin: AdminRecord | null,
  isBootstrapped: boolean,
  onData: (elections: ElectionRecord[]) => void
): Unsubscribe {
  const path = 'elections';
  const isSuper = isBootstrapped || admin?.role === 'super_admin';

  if (isSuper) {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => d.data() as ElectionRecord)),
      (error) => handleFirestoreError(error, OperationType.LIST, path)
    );
  }

  const assigned = (admin?.assignedElectionIds ?? []).slice(0, 30);
  if (assigned.length === 0) {
    onData([]);
    return () => {};
  }

  const q = query(collection(db, path), where('id', 'in', assigned));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as ElectionRecord);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeCategories(
  electionId: string,
  onData: (categories: ElectionCategoryRecord[]) => void
): Unsubscribe {
  const path = `elections/${electionId}/categories`;
  const q = query(collection(db, path), orderBy('displayOrder', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as ElectionCategoryRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function getCategories(electionId: string): Promise<ElectionCategoryRecord[]> {
  const path = `elections/${electionId}/categories`;
  try {
    const q = query(collection(db, path), orderBy('displayOrder', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ElectionCategoryRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeCandidates(
  electionId: string,
  onData: (candidates: CandidateRecord[]) => void
): Unsubscribe {
  const path = `elections/${electionId}/candidates`;
  const q = query(collection(db, path), orderBy('displayOrder', 'asc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as CandidateRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => onData(snap.exists() ? (snap.data() as UserProfile) : null),
    (error) => {
      if (!auth.currentUser || auth.currentUser.uid !== uid) {
        onData(null);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeAdminRecord(
  uid: string,
  onData: (admin: AdminRecord | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'admins', uid),
    (snap) => onData(snap.exists() ? (snap.data() as AdminRecord) : null),
    () => {
      onData(null);
    }
  );
}

export function subscribeParticipation(
  electionId: string,
  uid: string,
  onData: (record: ParticipationRecord | null) => void
): Unsubscribe {
  const path = `elections/${electionId}/participations/${uid}`;
  return onSnapshot(
    doc(db, 'elections', electionId, 'participations', uid),
    (snap) => onData(snap.exists() ? (snap.data() as ParticipationRecord) : null),
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().getTime();
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  return 0;
}

export function subscribeMyVotingHistory(
  uid: string,
  onData: (records: VotingHistoryRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `users/${uid}/voting_history`;
  const q = query(collection(db, 'users', uid, 'voting_history'), where('voterUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as VotingHistoryRecord);
      items.sort((a, b) => getTimestampMillis(b.castAt) - getTimestampMillis(a.castAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchMyElectionParticipations(
  uid: string,
  electionIds: string[]
): Promise<ParticipationRecord[]> {
  if (!isValidDocumentId(uid)) return [];
  const validIds = Array.from(new Set(electionIds.filter((id) => isValidDocumentId(id))));
  if (validIds.length === 0) return [];
  const snaps = await Promise.all(
    validIds.map(async (electionId) => {
      try {
        const snap = await getDoc(doc(db, 'elections', electionId, 'participations', uid));
        return snap.exists() ? (snap.data() as ParticipationRecord) : null;
      } catch {
        return null;
      }
    })
  );
  return snaps.filter((r): r is ParticipationRecord => Boolean(r && r.voteCount > 0));
}

export function subscribeAllVotingHistoryForAdmin(
  onData: (records: VotingHistoryRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'voting_history';
  return onSnapshot(
    collectionGroup(db, 'voting_history'),
    (snap) => {
      const items = snap.docs.map((d) => d.data() as VotingHistoryRecord);
      items.sort((a, b) => getTimestampMillis(b.castAt) - getTimestampMillis(a.castAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchParticipationsForAdmin(
  electionIds: string[]
): Promise<ParticipationRecord[]> {
  const validIds = Array.from(new Set(electionIds.filter((id) => isValidDocumentId(id))));
  if (validIds.length === 0) return [];
  const results = await Promise.all(
    validIds.map(async (electionId) => {
      try {
        const snap = await getDocs(collection(db, 'elections', electionId, 'participations'));
        return snap.docs
          .map((d) => d.data() as ParticipationRecord)
          .filter((r) => Boolean(r && r.voteCount > 0));
      } catch {
        return [] as ParticipationRecord[];
      }
    })
  );
  return results.flat();
}

export async function checkVoterEligibility(
  election: ElectionRecord,
  uid: string
): Promise<boolean> {
  const path = `elections/${election.id}/eligibleVoters/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'elections', election.id, 'eligibleVoters', uid));
    if (election.eligibilityMode === 'restricted') {
      return snap.exists() && (snap.data() as EligibleVoterRecord).eligible === true;
    }
    if (snap.exists() && (snap.data() as EligibleVoterRecord).eligible === false) {
      return false;
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ---------------------------------------------------------------------------
// Verified Voter Profile Registration & Account Access Verification
// ---------------------------------------------------------------------------

export interface AccountAccessCheckResult {
  hasUserProfile: boolean;
  userStatus: AccountStatus | null;
  isBootstrappedSuperAdmin: boolean;
  hasActiveAdmin: boolean;
  hasPendingInvite: boolean;
  hasAccount: boolean;
}

export async function checkExistingAccountAccess(
  uid: string,
  email: string,
  targetDb: Firestore = db
): Promise<AccountAccessCheckResult> {
  const emailLower = email.trim().toLowerCase();
  const isBootstrappedSuperAdmin =
    emailLower === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();

  let hasUserProfile = false;
  let userStatus: AccountStatus | null = null;
  let hasActiveAdmin = false;
  let hasPendingInvite = false;

  if (isValidDocumentId(uid)) {
    try {
      const userSnap = await getDoc(doc(targetDb, 'users', uid));
      if (userSnap.exists()) {
        hasUserProfile = true;
        userStatus = (userSnap.data() as UserProfile).status ?? 'active';
      }
    } catch {
      // Missing or inaccessible profile
    }

    try {
      const adminSnap = await getDoc(doc(targetDb, 'admins', uid));
      if (adminSnap.exists()) {
        const adm = adminSnap.data() as AdminRecord;
        hasActiveAdmin = adm.status === 'active';
      }
    } catch {
      // Non-admin user
    }
  }

  if (!hasUserProfile && !isBootstrappedSuperAdmin && !hasActiveAdmin && emailLower) {
    try {
      const inviteQ = query(
        collection(targetDb, 'admin_invites'),
        where('email', '==', emailLower),
        where('status', '==', 'pending'),
        limit(1)
      );
      const inviteSnaps = await getDocs(inviteQ);
      hasPendingInvite = !inviteSnaps.empty;
    } catch {
      hasPendingInvite = false;
    }
  }

  const hasAccount =
    hasUserProfile || isBootstrappedSuperAdmin || hasActiveAdmin || hasPendingInvite;

  return {
    hasUserProfile,
    userStatus,
    isBootstrappedSuperAdmin,
    hasActiveAdmin,
    hasPendingInvite,
    hasAccount,
  };
}

export async function registerUserProfile(params: {
  uid: string;
  email: string;
  fullName: string;
  authProvider: AuthProviderKind;
  language: Language;
}): Promise<void> {
  if (!isValidDocumentId(params.uid)) {
    throw new Error('Invalid user ID.');
  }
  const normalizedName = clampString(params.fullName, 120);
  if (!normalizedName) {
    throw new Error('Full name is required.');
  }
  const normalizedEmail = params.email.trim().toLowerCase().slice(0, 160);
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Verified email address is required.');
  }

  const userRef = doc(db, 'users', params.uid);
  const now = serverTimestamp();

  try {
    await setDoc(userRef, {
      uid: params.uid,
      fullName: normalizedName,
      email: normalizedEmail,
      emailVerified: true,
      authProvider: params.authProvider,
      status: 'active',
      language: params.language,
      identityVerificationLevel: 'email_verified',
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserLanguagePreference(uid: string, language: Language): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserFullName(uid: string, fullName: string): Promise<void> {
  const normalizedName = clampString(fullName, 120);
  if (!normalizedName) {
    throw new Error('Full name is required.');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: normalizedName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Secret Ballot Submission (Atomic Separation)
// ---------------------------------------------------------------------------

export async function submitSecretBallot(params: {
  electionId: string;
  candidateId: string;
  userId: string;
}): Promise<void> {
  const { electionId, candidateId, userId } = params;
  if (!isValidDocumentId(electionId) || !isValidDocumentId(candidateId) || !isValidDocumentId(userId)) {
    throw new Error('Invalid voting identifier.');
  }

  const ballotId = generateSafeId('blt');
  const ballotPath = `elections/${electionId}/ballots/${ballotId}`;
  let failedReadPath: string | null = null;
  let queuedWritePaths: string[] = [];

  try {
    await runTransaction(db, async (tx) => {
      failedReadPath = null;
      queuedWritePaths = [];

      const electionRef = doc(db, 'elections', electionId);
      const userRef = doc(db, 'users', userId);
      const eligRef = doc(db, 'elections', electionId, 'eligibleVoters', userId);
      const participationRef = doc(db, 'elections', electionId, 'participations', userId);
      const candidateRef = doc(db, 'elections', electionId, 'candidates', candidateId);

      const trackedGet = async (ref: ReturnType<typeof doc>, docPath: string) => {
        try {
          return await tx.get(ref);
        } catch (err) {
          failedReadPath = docPath;
          throw err;
        }
      };

      const [electionSnap, userSnap, eligSnap, partSnap, candSnap] = await Promise.all([
        trackedGet(electionRef, `elections/${electionId}`),
        trackedGet(userRef, `users/${userId}`),
        trackedGet(eligRef, `elections/${electionId}/eligibleVoters/${userId}`),
        trackedGet(participationRef, `elections/${electionId}/participations/${userId}`),
        trackedGet(candidateRef, `elections/${electionId}/candidates/${candidateId}`),
      ]);

      if (!electionSnap.exists()) throw new Error('Election not found.');
      const election = electionSnap.data() as ElectionRecord;

      if (election.votingMode === 'category') {
        throw new Error('This election requires category-based ballot submission.');
      }
      if (!election.isPublished || election.status !== 'active') {
        throw new Error('This election is not currently accepting votes.');
      }
      if (!userSnap.exists() || (userSnap.data() as UserProfile).status !== 'active') {
        throw new Error('Voter account is not active.');
      }

      if (election.eligibilityMode === 'restricted') {
        if (!eligSnap.exists() || (eligSnap.data() as EligibleVoterRecord).eligible !== true) {
          throw new Error('You are not eligible to vote in this election.');
        }
      } else if (eligSnap.exists() && (eligSnap.data() as EligibleVoterRecord).eligible === false) {
        throw new Error('You are not eligible to vote in this election.');
      }

      if (!candSnap.exists()) {
        throw new Error('Selected candidate does not exist in this election.');
      }

      const currentVoteCount = partSnap.exists()
        ? (partSnap.data() as ParticipationRecord).voteCount
        : 0;
      if (currentVoteCount >= election.votingLimit) {
        throw new Error('Voting limit reached for this election.');
      }

      const nextTotalVotes = (election.totalVotes || 0) + 1;
      const seqId = String(nextTotalVotes);
      const now = serverTimestamp();

      // 1. Participation record (counts only, zero candidate IDs or ballot IDs)
      queuedWritePaths.push(`elections/${electionId}/participations/${userId}`);
      if (currentVoteCount === 0) {
        tx.set(participationRef, {
          userId,
          electionId,
          voteCount: 1,
          updatedAt: now,
        });
      } else {
        tx.update(participationRef, {
          voteCount: currentVoteCount + 1,
          updatedAt: now,
        });
      }

      // 2. Anonymous ballot record (zero voter identity fields)
      queuedWritePaths.push(ballotPath);
      tx.set(doc(db, 'elections', electionId, 'ballots', ballotId), {
        ballotId,
        electionId,
        candidateId,
        castAt: now,
      });

      // 3. Unreadable sequence lock linking totalVotes step to one ballot without exposing ballotId
      queuedWritePaths.push(`elections/${electionId}/ballot_locks/${seqId}`);
      tx.set(doc(db, 'elections', electionId, 'ballot_locks', seqId), {
        seq: nextTotalVotes,
        electionId,
        ballotId,
        createdAt: now,
      });

      // 4. Aggregate tally increment (no lastBallotId to eliminate temporal correlation)
      queuedWritePaths.push(`elections/${electionId}/tallies/${candidateId}`);
      tx.set(
        doc(db, 'elections', electionId, 'tallies', candidateId),
        {
          candidateId,
          electionId,
          voteCount: increment(1),
          updatedAt: now,
        },
        { merge: true }
      );

      // 5. Election totalVotes increment (no lastBallotId on public election doc)
      queuedWritePaths.push(`elections/${electionId}`);
      tx.update(electionRef, {
        totalVotes: nextTotalVotes,
        updatedAt: now,
      });

      // 6. Owner-only private voting history receipt (zero admin read access, no ballotId link)
      const userData = userSnap.data() as UserProfile;
      const candData = candSnap.data() as CandidateRecord;
      const historyId = generateSafeId('hist');
      const voterEmail = (auth.currentUser?.email || userData.email || '').trim().toLowerCase().slice(0, 160);
      queuedWritePaths.push(`users/${userId}/voting_history/${historyId}`);
      tx.set(doc(db, 'users', userId, 'voting_history', historyId), {
        historyId,
        voterUid: userId,
        voterEmail,
        electionId,
        electionTitleEn: election.titleEn,
        electionTitleMy: election.titleMy,
        votingMode: 'simple',
        votedCandidates: [
          {
            candidateId,
            candidateNameEn: clampString(candData.nameEn, 160) || candidateId,
            candidateNameMy: clampString(candData.nameMy || candData.nameEn, 320) || candidateId,
          },
        ],
        castAt: now,
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{"error":')) {
      throw error;
    }
    if (
      error instanceof Error &&
      !error.message.toLowerCase().includes('permission') &&
      !error.message.toLowerCase().includes('insufficient')
    ) {
      throw error;
    }
    if (failedReadPath) {
      handleFirestoreError(error, OperationType.GET, failedReadPath);
    }
    const writeTarget =
      queuedWritePaths.length > 0
        ? `elections/${electionId} [tx writes: ${queuedWritePaths.join(', ')}]`
        : ballotPath;
    handleFirestoreError(error, OperationType.WRITE, writeTarget);
  }
}

export async function submitCategoryBallot(params: {
  electionId: string;
  selections: Record<string, string[]>;
  userId: string;
}): Promise<void> {
  const { electionId, selections, userId } = params;
  if (!isValidDocumentId(electionId) || !isValidDocumentId(userId)) {
    throw new Error('Invalid voting identifier.');
  }
  if (!selections || typeof selections !== 'object' || Array.isArray(selections)) {
    throw new Error('Category selections are required.');
  }

  const ballotId = generateSafeId('blt');
  const ballotPath = `elections/${electionId}/ballots/${ballotId}`;
  let failedReadPath: string | null = null;
  let queuedWritePaths: string[] = [];

  try {
    await runTransaction(db, async (tx) => {
      failedReadPath = null;
      queuedWritePaths = [];

      const electionRef = doc(db, 'elections', electionId);
      const userRef = doc(db, 'users', userId);
      const eligRef = doc(db, 'elections', electionId, 'eligibleVoters', userId);
      const participationRef = doc(db, 'elections', electionId, 'participations', userId);

      const trackedGet = async (ref: ReturnType<typeof doc>, docPath: string) => {
        try {
          return await tx.get(ref);
        } catch (err) {
          failedReadPath = docPath;
          throw err;
        }
      };

      const [electionSnap, userSnap, eligSnap, partSnap] = await Promise.all([
        trackedGet(electionRef, `elections/${electionId}`),
        trackedGet(userRef, `users/${userId}`),
        trackedGet(eligRef, `elections/${electionId}/eligibleVoters/${userId}`),
        trackedGet(participationRef, `elections/${electionId}/participations/${userId}`),
      ]);

      if (!electionSnap.exists()) throw new Error('Election not found.');
      const election = electionSnap.data() as ElectionRecord;

      if (election.votingMode !== 'category') {
        throw new Error('This election is configured for simple voting.');
      }
      if (!election.isPublished || election.status !== 'active') {
        throw new Error('This election is not currently accepting votes.');
      }
      if (!userSnap.exists() || (userSnap.data() as UserProfile).status !== 'active') {
        throw new Error('Voter account is not active.');
      }

      if (election.eligibilityMode === 'restricted') {
        if (!eligSnap.exists() || (eligSnap.data() as EligibleVoterRecord).eligible !== true) {
          throw new Error('You are not eligible to vote in this election.');
        }
      } else if (eligSnap.exists() && (eligSnap.data() as EligibleVoterRecord).eligible === false) {
        throw new Error('You are not eligible to vote in this election.');
      }

      if (partSnap.exists()) {
        throw new Error('Voting limit reached for this election.');
      }

      const categoryIds = election.categoryIds ?? [];
      const categoryRequirements = election.categoryRequirements ?? {};
      if (categoryIds.length === 0) {
        throw new Error('No categories configured for this election.');
      }

      // Read category documents to verify names & authoritative requirements
      const catSnaps = await Promise.all(
        categoryIds.map((cid) =>
          trackedGet(
            doc(db, 'elections', electionId, 'categories', cid),
            `elections/${electionId}/categories/${cid}`
          )
        )
      );

      // Ensure no extra/unknown category keys were submitted
      for (const submittedKey of Object.keys(selections)) {
        if (!categoryIds.includes(submittedKey)) {
          throw new Error(`Invalid voting category: ${submittedKey}`);
        }
      }

      const normalizedSelections: Record<string, string[]> = {};
      const allCandidateIds: string[] = [];
      const seenCandidates = new Set<string>();
      const categoryCounts: Record<string, number> = {};
      let totalRequired = 0;

      for (let i = 0; i < categoryIds.length; i++) {
        const cid = categoryIds[i];
        const catSnap = catSnaps[i];
        if (!catSnap.exists()) {
          throw new Error('Election category configuration is incomplete.');
        }
        const catData = catSnap.data() as ElectionCategoryRecord;
        const reqCount = catData.requiredSelections;
        if (reqCount !== categoryRequirements[cid]) {
          throw new Error('Category requirement mismatch.');
        }
        totalRequired += reqCount;

        const chosen = selections[cid] ?? [];
        if (!Array.isArray(chosen) || chosen.length !== reqCount) {
          const catLabel = catData.nameEn || cid;
          if (!Array.isArray(chosen) || chosen.length < reqCount) {
            throw new Error(
              `You must select ${reqCount} ${catLabel} candidate${reqCount > 1 ? 's' : ''} before submitting your vote.`
            );
          }
          throw new Error(
            `You cannot select more than ${reqCount} candidate${reqCount > 1 ? 's' : ''} in ${catLabel}.`
          );
        }

        const cleanList: string[] = [];
        for (const candId of chosen) {
          if (!isValidDocumentId(candId)) {
            throw new Error('Invalid candidate identifier.');
          }
          if (seenCandidates.has(candId)) {
            throw new Error('Duplicate candidate selection is not allowed.');
          }
          seenCandidates.add(candId);
          cleanList.push(candId);
          allCandidateIds.push(candId);
        }
        normalizedSelections[cid] = cleanList;
        categoryCounts[cid] = cleanList.length;
      }

      if (totalRequired !== election.votingLimit || allCandidateIds.length !== election.votingLimit) {
        throw new Error('Selection count does not match election voting limit.');
      }

      // Read candidate docs atomically (never read tallies here since voters do not have read access to tallies)
      const candSnaps = await Promise.all(
        allCandidateIds.map((id) =>
          trackedGet(
            doc(db, 'elections', electionId, 'candidates', id),
            `elections/${electionId}/candidates/${id}`
          )
        )
      );

      for (const [cid, list] of Object.entries(normalizedSelections)) {
        for (const candId of list) {
          const idx = allCandidateIds.indexOf(candId);
          const candSnap = candSnaps[idx];
          if (!candSnap.exists()) {
            throw new Error('Selected candidate does not exist in this election.');
          }
          const candData = candSnap.data() as CandidateRecord;
          if (candData.categoryId !== cid) {
            throw new Error('Selected candidate does not belong to the assigned category.');
          }
        }
      }

      const nextTotalVotes = (election.totalVotes || 0) + totalRequired;
      const seqId = String(nextTotalVotes);
      const now = serverTimestamp();

      // 1. Participation record (counts only, zero candidate IDs or ballot IDs)
      queuedWritePaths.push(`elections/${electionId}/participations/${userId}`);
      tx.set(participationRef, {
        userId,
        electionId,
        voteCount: totalRequired,
        categoryCounts,
        updatedAt: now,
      });

      // 2. Anonymous ballot record (zero voter IDs)
      queuedWritePaths.push(ballotPath);
      tx.set(doc(db, 'elections', electionId, 'ballots', ballotId), {
        ballotId,
        electionId,
        votingMode: 'category',
        selections: normalizedSelections,
        allCandidateIds,
        castAt: now,
      });

      // 3. Unreadable sequence lock linking totalVotes step to one ballot without exposing ballotId
      queuedWritePaths.push(`elections/${electionId}/ballot_locks/${seqId}`);
      tx.set(doc(db, 'elections', electionId, 'ballot_locks', seqId), {
        seq: nextTotalVotes,
        electionId,
        ballotId,
        createdAt: now,
      });

      // 4. Aggregate tallies (no lastBallotId to eliminate temporal correlation)
      for (const candId of allCandidateIds) {
        const tPath = `elections/${electionId}/tallies/${candId}`;
        queuedWritePaths.push(tPath);
        const tRef = doc(db, 'elections', electionId, 'tallies', candId);
        tx.set(
          tRef,
          {
            candidateId: candId,
            electionId,
            voteCount: increment(1),
            updatedAt: now,
          },
          { merge: true }
        );
      }

      // 5. Election totalVotes increment (no lastBallotId on public election doc)
      queuedWritePaths.push(`elections/${electionId}`);
      tx.update(electionRef, {
        totalVotes: nextTotalVotes,
        updatedAt: now,
      });

      // 6. Owner-only private voting history receipt (zero admin read access, no ballotId link)
      const userData = userSnap.data() as UserProfile;
      const historyId = generateSafeId('hist');
      const voterEmail = (auth.currentUser?.email || userData.email || '').trim().toLowerCase().slice(0, 160);
      const categoryMap = new Map<string, ElectionCategoryRecord>();
      for (let i = 0; i < categoryIds.length; i++) {
        categoryMap.set(categoryIds[i], catSnaps[i].data() as ElectionCategoryRecord);
      }
      const votedCandidates: VotedCandidateSnapshot[] = [];
      for (const cid of categoryIds) {
        const catData = categoryMap.get(cid);
        const list = normalizedSelections[cid] ?? [];
        for (const candId of list) {
          const idx = allCandidateIds.indexOf(candId);
          const candData = candSnaps[idx].data() as CandidateRecord;
          votedCandidates.push({
            candidateId: candId,
            candidateNameEn: clampString(candData.nameEn, 160) || candId,
            candidateNameMy: clampString(candData.nameMy || candData.nameEn, 320) || candId,
            categoryId: cid,
            categoryNameEn: clampString(catData?.nameEn || cid, 120) || cid,
            categoryNameMy: clampString(catData?.nameMy || catData?.nameEn || cid, 240) || cid,
          });
        }
      }
      queuedWritePaths.push(`users/${userId}/voting_history/${historyId}`);
      tx.set(doc(db, 'users', userId, 'voting_history', historyId), {
        historyId,
        voterUid: userId,
        voterEmail,
        electionId,
        electionTitleEn: election.titleEn,
        electionTitleMy: election.titleMy,
        votingMode: 'category',
        votedCandidates,
        castAt: now,
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('{"error":')) {
      throw error;
    }
    if (
      error instanceof Error &&
      !error.message.toLowerCase().includes('permission') &&
      !error.message.toLowerCase().includes('insufficient')
    ) {
      throw error;
    }
    if (failedReadPath) {
      handleFirestoreError(error, OperationType.GET, failedReadPath);
    }
    const writeTarget =
      queuedWritePaths.length > 0
        ? `elections/${electionId} [tx writes: ${queuedWritePaths.join(', ')}]`
        : ballotPath;
    handleFirestoreError(error, OperationType.WRITE, writeTarget);
  }
}

// ---------------------------------------------------------------------------
// Admin Bootstrap, Invites & Audit Logging
// ---------------------------------------------------------------------------

export async function loadOrBootstrapAdmin(params: {
  uid: string;
  email: string;
  fullName: string;
}): Promise<{ admin: AdminRecord | null; pendingInvite: AdminInviteRecord | null }> {
  if (!isValidDocumentId(params.uid) || !auth.currentUser || auth.currentUser.uid !== params.uid) {
    return { admin: null, pendingInvite: null };
  }

  const emailLower = params.email.trim().toLowerCase();
  const isBootstrapped = emailLower === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase();
  const adminRef = doc(db, 'admins', params.uid);

  let adminSnap;
  try {
    adminSnap = await getDoc(adminRef);
  } catch (error) {
    if (!auth.currentUser || auth.currentUser.uid !== params.uid) {
      return { admin: null, pendingInvite: null };
    }
    handleFirestoreError(error, OperationType.GET, `admins/${params.uid}`);
  }

  if (adminSnap.exists()) {
    return { admin: adminSnap.data() as AdminRecord, pendingInvite: null };
  }

  if (isBootstrapped) {
    try {
      const now = serverTimestamp();
      const record: AdminRecord = {
        uid: params.uid,
        email: emailLower,
        fullName: clampString(params.fullName || 'Super Administrator', 120),
        role: 'super_admin',
        status: 'active',
        assignedElectionIds: [],
        permissions: { ...FULL_ADMIN_PERMISSIONS },
        createdBy: params.uid,
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(adminRef, record);
      return { admin: record, pendingInvite: null };
    } catch (error) {
      if (!auth.currentUser || auth.currentUser.uid !== params.uid) {
        return { admin: null, pendingInvite: null };
      }
      handleFirestoreError(error, OperationType.WRITE, `admins/${params.uid}`);
    }
  }

  // Check if there is a pending invite for this verified email
  try {
    const inviteQ = query(
      collection(db, 'admin_invites'),
      where('email', '==', emailLower),
      where('status', '==', 'pending'),
      limit(1)
    );
    const inviteSnaps = await getDocs(inviteQ);
    if (!inviteSnaps.empty) {
      return { admin: null, pendingInvite: inviteSnaps.docs[0].data() as AdminInviteRecord };
    }
  } catch {
    // Non-admin voters without invites safely fall through
  }

  return { admin: null, pendingInvite: null };
}

export async function claimAdminInvite(params: {
  uid: string;
  email: string;
  invite: AdminInviteRecord;
}): Promise<AdminRecord> {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  const adminRef = doc(db, 'admins', params.uid);
  const inviteRef = doc(db, 'admin_invites', params.invite.inviteId);

  const adminData: AdminRecord = {
    uid: params.uid,
    email: params.email.trim().toLowerCase(),
    fullName: params.invite.fullName,
    role: 'election_admin',
    status: 'active',
    assignedElectionIds: params.invite.assignedElectionIds,
    permissions: params.invite.permissions,
    inviteId: params.invite.inviteId,
    createdBy: params.invite.createdBy,
    createdAt: now,
    updatedAt: now,
  };

  batch.set(adminRef, adminData);
  batch.update(inviteRef, {
    status: 'accepted',
    updatedAt: now,
  });

  try {
    await batch.commit();
    return adminData;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${params.uid}`);
  }
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: string;
  targetType: AuditLogRecord['targetType'];
  targetId: string;
  electionId?: string;
  details: string;
}): Promise<void> {
  const id = generateSafeId('log');
  const path = `audit_logs/${id}`;
  const payload: Record<string, unknown> = {
    id,
    actorUid: params.actorUid,
    actorEmail: clampString(params.actorEmail, 160),
    actorRole: params.actorRole,
    action: clampString(params.action, 80),
    targetType: params.targetType,
    targetId: clampString(params.targetId, 128),
    details: clampString(params.details, 500),
    createdAt: serverTimestamp(),
  };
  if (params.electionId) {
    payload.electionId = clampString(params.electionId, 128);
  }
  try {
    await setDoc(doc(db, 'audit_logs', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin Election & Candidate CRUD
// ---------------------------------------------------------------------------

export async function createElection(
  actor: AdminRecord,
  input: {
    titleEn: string;
    titleMy: string;
    descriptionEn: string;
    descriptionMy: string;
    imageUrl: string;
    startAt: string;
    endAt: string;
    status: ElectionStatus;
    isPublished: boolean;
    votingLimit: number;
    votingMode?: VotingMode;
    categories?: ElectionCategoryInput[];
    eligibilityMode: EligibilityMode;
  }
): Promise<string> {
  const cleanImage = sanitizeImageUrl(input.imageUrl);
  const votingMode: VotingMode = input.votingMode === 'category' ? 'category' : 'simple';
  const normalizedCategories =
    votingMode === 'category'
      ? (input.categories ?? []).map((c, idx) => ({
          id: c.id || generateSafeId('cat'),
          nameEn: clampString(c.nameEn, 120),
          nameMy: clampString(c.nameMy, 240),
          requiredSelections: Number(c.requiredSelections) || 1,
          displayOrder: Number.isInteger(c.displayOrder) ? c.displayOrder : idx,
        }))
      : undefined;

  const computedLimit =
    votingMode === 'category'
      ? (normalizedCategories ?? []).reduce((sum, c) => sum + c.requiredSelections, 0)
      : input.votingLimit;

  const validationErr = validateElectionInput({
    ...input,
    imageUrl: cleanImage,
    votingLimit: computedLimit,
    votingMode,
    categories: normalizedCategories,
  });
  if (validationErr) throw new Error(validationErr);

  const id = generateSafeId('elec');
  const path = `elections/${id}`;
  const now = serverTimestamp();
  const batch = writeBatch(db);

  const electionDoc: Record<string, unknown> = {
    id,
    titleEn: clampString(input.titleEn, 200),
    titleMy: clampString(input.titleMy, 400),
    descriptionEn: clampString(input.descriptionEn, 3000),
    descriptionMy: clampString(input.descriptionMy, 5000),
    imageUrl: cleanImage,
    startAt: input.startAt,
    endAt: input.endAt,
    status: input.status,
    isPublished: input.isPublished,
    votingLimit: computedLimit,
    votingMode,
    eligibilityMode: input.eligibilityMode,
    totalVotes: 0,
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  };

  if (votingMode === 'category' && normalizedCategories) {
    electionDoc.categoryIds = normalizedCategories.map((c) => c.id);
    electionDoc.categoryRequirements = Object.fromEntries(
      normalizedCategories.map((c) => [c.id, c.requiredSelections])
    );
    for (const cat of normalizedCategories) {
      batch.set(doc(db, 'elections', id, 'categories', cat.id), {
        id: cat.id,
        electionId: id,
        nameEn: cat.nameEn,
        nameMy: cat.nameMy,
        requiredSelections: cat.requiredSelections,
        displayOrder: cat.displayOrder,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  batch.set(doc(db, 'elections', id), electionDoc);

  try {
    await batch.commit();
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_ELECTION',
      targetType: 'election',
      targetId: id,
      electionId: id,
      details: `Created ${votingMode} election "${clampString(input.titleEn, 80)}"`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateElectionDetails(
  actor: AdminRecord,
  electionId: string,
  input: {
    titleEn: string;
    titleMy: string;
    descriptionEn: string;
    descriptionMy: string;
    imageUrl: string;
    startAt: string;
    endAt: string;
    status?: ElectionStatus;
    isPublished: boolean;
    votingLimit: number;
    votingMode?: VotingMode;
    categories?: ElectionCategoryInput[];
    eligibilityMode: EligibilityMode;
  }
): Promise<void> {
  const path = `elections/${electionId}`;
  const cleanImage = sanitizeImageUrl(input.imageUrl);

  try {
    const [existingSnap, existingCatSnaps, existingCandSnaps] = await Promise.all([
      getDoc(doc(db, 'elections', electionId)),
      getDocs(collection(db, 'elections', electionId, 'categories')),
      getDocs(collection(db, 'elections', electionId, 'candidates')),
    ]);

    if (!existingSnap.exists()) throw new Error('Election not found.');
    const existingElection = existingSnap.data() as ElectionRecord;
    const isLockedStructure =
      existingElection.status !== 'upcoming' || (existingElection.totalVotes || 0) > 0;

    const existingMode: VotingMode =
      existingElection.votingMode === 'category' ? 'category' : 'simple';
    const requestedMode: VotingMode =
      input.votingMode === 'category' ? 'category' : input.votingMode === 'simple' ? 'simple' : existingMode;

    if (isLockedStructure) {
      // Preserve locked voting mode, limit, and categories after voting begins
      const validationErr = validateElectionInput({
        ...input,
        imageUrl: cleanImage,
        votingLimit: existingElection.votingLimit,
        votingMode: existingMode,
        categories:
          existingMode === 'category'
            ? existingCatSnaps.docs.map((d) => d.data() as ElectionCategoryRecord)
            : undefined,
      });
      if (validationErr) throw new Error(validationErr);

      const updatePayload: Record<string, unknown> = {
        titleEn: clampString(input.titleEn, 200),
        titleMy: clampString(input.titleMy, 400),
        descriptionEn: clampString(input.descriptionEn, 3000),
        descriptionMy: clampString(input.descriptionMy, 5000),
        imageUrl: cleanImage,
        startAt: input.startAt,
        endAt: input.endAt,
        isPublished: input.isPublished,
        eligibilityMode: input.eligibilityMode,
        updatedAt: serverTimestamp(),
      };
      if (actor.role === 'super_admin' && input.status) {
        updatePayload.status = input.status;
      }

      await updateDoc(doc(db, 'elections', electionId), updatePayload);
      await recordAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'UPDATE_ELECTION',
        targetType: 'election',
        targetId: electionId,
        electionId,
        details: `Updated election "${clampString(input.titleEn, 80)}"`,
      });
      return;
    }

    // Upcoming & 0 votes: allow full category / mode configuration
    const existingCategoryInputs: ElectionCategoryInput[] = existingCatSnaps.docs
      .map((d) => d.data() as ElectionCategoryRecord)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({
        id: c.id,
        nameEn: c.nameEn,
        nameMy: c.nameMy,
        requiredSelections: c.requiredSelections,
        displayOrder: c.displayOrder,
      }));

    const normalizedCategories =
      requestedMode === 'category'
        ? (input.categories !== undefined
            ? input.categories
            : input.votingMode === undefined
              ? existingCategoryInputs
              : []
          ).map((c, idx) => ({
            id: c.id || generateSafeId('cat'),
            nameEn: clampString(c.nameEn, 120),
            nameMy: clampString(c.nameMy, 240),
            requiredSelections: Number(c.requiredSelections) || 1,
            displayOrder: Number.isInteger(c.displayOrder) ? c.displayOrder : idx,
          }))
        : undefined;

    const computedLimit =
      requestedMode === 'category'
        ? (normalizedCategories ?? []).reduce((sum, c) => sum + c.requiredSelections, 0)
        : input.votingLimit;

    const validationErr = validateElectionInput({
      ...input,
      imageUrl: cleanImage,
      votingLimit: computedLimit,
      votingMode: requestedMode,
      categories: normalizedCategories,
    });
    if (validationErr) throw new Error(validationErr);

    // Prevent removing categories that still have assigned candidates
    const nextCatIdSet = new Set((normalizedCategories ?? []).map((c) => c.id));
    if (requestedMode === 'category') {
      for (const candDoc of existingCandSnaps.docs) {
        const cand = candDoc.data() as CandidateRecord;
        if (cand.categoryId && !nextCatIdSet.has(cand.categoryId)) {
          throw new Error(
            'Cannot remove a category that still has assigned candidates. Reassign or remove those candidates first.'
          );
        }
      }
    }

    const now = serverTimestamp();
    const batch = writeBatch(db);
    const electionUpdate: Record<string, unknown> = {
      titleEn: clampString(input.titleEn, 200),
      titleMy: clampString(input.titleMy, 400),
      descriptionEn: clampString(input.descriptionEn, 3000),
      descriptionMy: clampString(input.descriptionMy, 5000),
      imageUrl: cleanImage,
      startAt: input.startAt,
      endAt: input.endAt,
      isPublished: input.isPublished,
      votingLimit: computedLimit,
      votingMode: requestedMode,
      eligibilityMode: input.eligibilityMode,
      updatedAt: now,
    };

    if (actor.role === 'super_admin' && input.status) {
      electionUpdate.status = input.status;
    }

    const existingCatMap = new Map<string, ElectionCategoryRecord>();
    for (const d of existingCatSnaps.docs) {
      existingCatMap.set(d.id, d.data() as ElectionCategoryRecord);
    }

    if (requestedMode === 'category' && normalizedCategories) {
      electionUpdate.categoryIds = normalizedCategories.map((c) => c.id);
      electionUpdate.categoryRequirements = Object.fromEntries(
        normalizedCategories.map((c) => [c.id, c.requiredSelections])
      );

      for (const cat of normalizedCategories) {
        const catRef = doc(db, 'elections', electionId, 'categories', cat.id);
        if (existingCatMap.has(cat.id)) {
          batch.update(catRef, {
            nameEn: cat.nameEn,
            nameMy: cat.nameMy,
            requiredSelections: cat.requiredSelections,
            displayOrder: cat.displayOrder,
            updatedAt: now,
          });
        } else {
          batch.set(catRef, {
            id: cat.id,
            electionId,
            nameEn: cat.nameEn,
            nameMy: cat.nameMy,
            requiredSelections: cat.requiredSelections,
            displayOrder: cat.displayOrder,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const oldCatId of existingCatMap.keys()) {
        if (!nextCatIdSet.has(oldCatId)) {
          batch.delete(doc(db, 'elections', electionId, 'categories', oldCatId));
        }
      }
    } else {
      electionUpdate.categoryIds = deleteField();
      electionUpdate.categoryRequirements = deleteField();
      for (const oldCatId of existingCatMap.keys()) {
        batch.delete(doc(db, 'elections', electionId, 'categories', oldCatId));
      }
    }

    batch.update(doc(db, 'elections', electionId), electionUpdate);
    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_ELECTION',
      targetType: 'election',
      targetId: electionId,
      electionId,
      details: `Updated ${requestedMode} election "${clampString(input.titleEn, 80)}"`,
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{"error":')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function transitionElectionStatus(
  actor: AdminRecord,
  electionId: string,
  newStatus: 'active' | 'ended'
): Promise<void> {
  const path = `elections/${electionId}`;
  try {
    await updateDoc(doc(db, 'elections', electionId), {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: newStatus === 'active' ? 'START_VOTING' : 'STOP_VOTING',
      targetType: 'election',
      targetId: electionId,
      electionId,
      details: `Changed election status to ${newStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteElection(actor: AdminRecord, electionId: string): Promise<void> {
  const path = `elections/${electionId}`;
  try {
    await deleteDoc(doc(db, 'elections', electionId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_ELECTION',
      targetType: 'election',
      targetId: electionId,
      electionId,
      details: `Permanently deleted election ${electionId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCandidate(
  actor: AdminRecord,
  electionId: string,
  input: {
    nameEn: string;
    nameMy: string;
    descriptionEn: string;
    descriptionMy: string;
    photoUrl: string;
    displayOrder: number;
    categoryId?: string;
  }
): Promise<string> {
  const cleanPhoto = sanitizeImageUrl(input.photoUrl);
  const candidateId = generateSafeId('cand');
  const path = `elections/${electionId}/candidates/${candidateId}`;

  try {
    const elecSnap = await getDoc(doc(db, 'elections', electionId));
    if (!elecSnap.exists()) throw new Error('Election not found.');
    const election = elecSnap.data() as ElectionRecord;
    const isCategoryMode = election.votingMode === 'category';

    const validationErr = validateCandidateInput({
      ...input,
      photoUrl: cleanPhoto,
      requireCategory: isCategoryMode,
    });
    if (validationErr) throw new Error(validationErr);

    if (isCategoryMode) {
      if (!input.categoryId || !(election.categoryIds ?? []).includes(input.categoryId)) {
        throw new Error('Selected voting category does not exist in this election.');
      }
      const catSnap = await getDoc(doc(db, 'elections', electionId, 'categories', input.categoryId));
      if (!catSnap.exists()) {
        throw new Error('Selected voting category does not exist.');
      }
    }

    const batch = writeBatch(db);
    const now = serverTimestamp();

    const candPayload: Record<string, unknown> = {
      id: candidateId,
      electionId,
      nameEn: clampString(input.nameEn, 160),
      nameMy: clampString(input.nameMy, 320),
      descriptionEn: clampString(input.descriptionEn, 2000),
      descriptionMy: clampString(input.descriptionMy, 4000),
      photoUrl: cleanPhoto,
      displayOrder: input.displayOrder,
      createdAt: now,
      updatedAt: now,
    };
    if (isCategoryMode && input.categoryId) {
      candPayload.categoryId = input.categoryId;
    }

    batch.set(doc(db, 'elections', electionId, 'candidates', candidateId), candPayload);

    // Initialize aggregate tally at 0 atomically (with categoryId in category mode)
    const tallyPayload: Record<string, unknown> = {
      candidateId,
      electionId,
      voteCount: 0,
      updatedAt: now,
    };
    if (isCategoryMode && input.categoryId) {
      tallyPayload.categoryId = input.categoryId;
    }
    batch.set(doc(db, 'elections', electionId, 'tallies', candidateId), tallyPayload);

    await batch.commit();
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_CANDIDATE',
      targetType: 'candidate',
      targetId: candidateId,
      electionId,
      details: `Added candidate "${clampString(input.nameEn, 80)}"`,
    });
    return candidateId;
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{"error":')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCandidate(
  actor: AdminRecord,
  electionId: string,
  candidateId: string,
  input: {
    nameEn: string;
    nameMy: string;
    descriptionEn: string;
    descriptionMy: string;
    photoUrl: string;
    displayOrder: number;
    categoryId?: string;
  }
): Promise<void> {
  const cleanPhoto = sanitizeImageUrl(input.photoUrl);
  const path = `elections/${electionId}/candidates/${candidateId}`;

  try {
    const [elecSnap, existingCandSnap, existingTallySnap] = await Promise.all([
      getDoc(doc(db, 'elections', electionId)),
      getDoc(doc(db, 'elections', electionId, 'candidates', candidateId)),
      getDoc(doc(db, 'elections', electionId, 'tallies', candidateId)),
    ]);
    if (!elecSnap.exists()) throw new Error('Election not found.');
    if (!existingCandSnap.exists()) throw new Error('Candidate not found.');

    const election = elecSnap.data() as ElectionRecord;
    const existingCand = existingCandSnap.data() as CandidateRecord;
    const isCategoryMode = election.votingMode === 'category';
    const isLocked = election.status !== 'upcoming' || (election.totalVotes || 0) > 0;

    const effectiveCategoryId = isCategoryMode
      ? isLocked && existingCand.categoryId
        ? existingCand.categoryId
        : input.categoryId
      : undefined;

    const validationErr = validateCandidateInput({
      ...input,
      categoryId: effectiveCategoryId,
      photoUrl: cleanPhoto,
      requireCategory: isCategoryMode,
    });
    if (validationErr) throw new Error(validationErr);

    if (isCategoryMode) {
      if (isLocked && existingCand.categoryId && input.categoryId && input.categoryId !== existingCand.categoryId) {
        throw new Error('Candidate category cannot be changed after voting begins.');
      }
      if (!effectiveCategoryId || !(election.categoryIds ?? []).includes(effectiveCategoryId)) {
        throw new Error('Selected voting category does not exist in this election.');
      }
      const catSnap = await getDoc(doc(db, 'elections', electionId, 'categories', effectiveCategoryId));
      if (!catSnap.exists()) {
        throw new Error('Selected voting category does not exist.');
      }
    }

    const now = serverTimestamp();
    const updatePayload: Record<string, unknown> = {
      nameEn: clampString(input.nameEn, 160),
      nameMy: clampString(input.nameMy, 320),
      descriptionEn: clampString(input.descriptionEn, 2000),
      descriptionMy: clampString(input.descriptionMy, 4000),
      photoUrl: cleanPhoto,
      displayOrder: input.displayOrder,
      updatedAt: now,
    };
    if (isCategoryMode && effectiveCategoryId) {
      updatePayload.categoryId = effectiveCategoryId;
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'elections', electionId, 'candidates', candidateId), updatePayload);
    if (
      !isLocked &&
      isCategoryMode &&
      effectiveCategoryId &&
      existingTallySnap.exists() &&
      (existingTallySnap.data() as TallyRecord).categoryId !== effectiveCategoryId
    ) {
      batch.update(doc(db, 'elections', electionId, 'tallies', candidateId), {
        categoryId: effectiveCategoryId,
        updatedAt: now,
      });
    }
    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_CANDIDATE',
      targetType: 'candidate',
      targetId: candidateId,
      electionId,
      details: `Updated candidate "${clampString(input.nameEn, 80)}"`,
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{"error":')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCandidate(
  actor: AdminRecord,
  electionId: string,
  candidateId: string,
  candidateName: string
): Promise<void> {
  const path = `elections/${electionId}/candidates/${candidateId}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'elections', electionId, 'candidates', candidateId));
  batch.delete(doc(db, 'elections', electionId, 'tallies', candidateId));
  try {
    await batch.commit();
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_CANDIDATE',
      targetType: 'candidate',
      targetId: candidateId,
      electionId,
      details: `Removed candidate "${clampString(candidateName, 80)}"`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Voter Management, Eligibility, Admins, Results, Audit Logs & Settings
// ---------------------------------------------------------------------------

export function subscribeAllUsers(onData: (users: UserProfile[]) => void): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as UserProfile)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function setUserAccountStatus(
  actor: AdminRecord,
  userId: string,
  status: AccountStatus,
  userName: string
): Promise<void> {
  if (!isValidDocumentId(userId)) {
    throw new Error('Invalid user ID.');
  }
  if (userId === actor.uid) {
    throw new Error('You cannot disable or modify your own account status.');
  }

  const path = `users/${userId}`;
  try {
    const targetSnap = await getDoc(doc(db, 'users', userId));
    if (!targetSnap.exists()) {
      throw new Error('User profile not found.');
    }
    const targetUser = targetSnap.data() as UserProfile;
    if (targetUser.email.trim().toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('Cannot disable the primary Super Admin account.');
    }
    if (actor.role === 'super_admin') {
      const targetAdminSnap = await getDoc(doc(db, 'admins', userId));
      if (targetAdminSnap.exists() && (targetAdminSnap.data() as AdminRecord).role === 'super_admin') {
        throw new Error('Cannot disable an active Super Admin account.');
      }
    }

    await updateDoc(doc(db, 'users', userId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: status === 'disabled' ? 'DISABLE_USER' : 'ENABLE_USER',
      targetType: 'user',
      targetId: userId,
      details: `${status === 'disabled' ? 'Disabled' : 'Re-enabled'} user ${clampString(userName, 80)} (${clampString(targetUser.email, 80)})`,
    });
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('{"error":') && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserFirestoreAccount(
  actor: AdminRecord,
  targetUser: UserProfile,
  electionIds: string[]
): Promise<void> {
  if (actor.role !== 'super_admin') {
    throw new Error('Only a Super Admin can permanently delete user accounts.');
  }
  if (!isValidDocumentId(targetUser.uid)) {
    throw new Error('Invalid user ID.');
  }
  if (targetUser.uid === actor.uid) {
    throw new Error('You cannot permanently delete your own account.');
  }
  const normalizedTargetEmail = targetUser.email.trim().toLowerCase();
  if (normalizedTargetEmail === BOOTSTRAPPED_SUPER_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Cannot permanently delete the primary Super Admin account.');
  }

  const userPath = `users/${targetUser.uid}`;
  try {
    // Verify target is not an active super_admin, and collect voting history + eligibility overrides
    const uniqueElectionIds = Array.from(new Set(electionIds.filter((id) => isValidDocumentId(id))));
    const [adminSnap, historySnaps, ...eligSnaps] = await Promise.all([
      getDoc(doc(db, 'admins', targetUser.uid)),
      getDocs(collection(db, 'users', targetUser.uid, 'voting_history')),
      ...uniqueElectionIds.map((electionId) =>
        getDoc(doc(db, 'elections', electionId, 'eligibleVoters', targetUser.uid))
      ),
    ]);
    if (adminSnap.exists() && (adminSnap.data() as AdminRecord).role === 'super_admin') {
      throw new Error('Cannot permanently delete an active Super Admin account.');
    }

    const inviteSnaps = normalizedTargetEmail
      ? await getDocs(query(collection(db, 'admin_invites'), where('email', '==', normalizedTargetEmail)))
      : null;

    // Atomically remove voting_history receipts (contains voterEmail), non-super admin record,
    // invites, eligibility overrides, and user profile (deleted last).
    // NEVER touch ballots, ballot_locks, tallies, participations, or elections.totalVotes.
    const refsToDelete = [...historySnaps.docs.map((d) => d.ref)];
    if (adminSnap.exists()) {
      refsToDelete.push(doc(db, 'admins', targetUser.uid));
    }
    if (inviteSnaps) {
      for (const invDoc of inviteSnaps.docs) {
        refsToDelete.push(invDoc.ref);
      }
    }
    for (let i = 0; i < uniqueElectionIds.length; i++) {
      if (eligSnaps[i]?.exists()) {
        refsToDelete.push(doc(db, 'elections', uniqueElectionIds[i], 'eligibleVoters', targetUser.uid));
      }
    }
    refsToDelete.push(doc(db, 'users', targetUser.uid));

    for (let start = 0; start < refsToDelete.length; start += 450) {
      const chunk = refsToDelete.slice(start, start + 450);
      const batch = writeBatch(db);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_USER',
      targetType: 'user',
      targetId: targetUser.uid,
      details: `Permanently deleted user account (${targetUser.uid}); purged profile, email, and voting history receipts while preserving anonymized ballots and tallies`,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      !error.message.startsWith('{"error":') &&
      !error.message.toLowerCase().includes('permission') &&
      !error.message.toLowerCase().includes('insufficient')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}

export async function updateUserVerificationLevel(
  actor: AdminRecord,
  userId: string,
  level: IdentityVerificationLevel
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      identityVerificationLevel: level,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_VERIFICATION_LEVEL',
      targetType: 'user',
      targetId: userId,
      details: `Set verification level to ${level}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeEligibleVoters(
  electionId: string,
  onData: (records: EligibleVoterRecord[]) => void
): Unsubscribe {
  const path = `elections/${electionId}/eligibleVoters`;
  return onSnapshot(
    collection(db, 'elections', electionId, 'eligibleVoters'),
    (snap) => onData(snap.docs.map((d) => d.data() as EligibleVoterRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function setVoterElectionEligibility(
  actor: AdminRecord,
  electionId: string,
  userId: string,
  eligible: boolean
): Promise<void> {
  const path = `elections/${electionId}/eligibleVoters/${userId}`;
  try {
    await setDoc(doc(db, 'elections', electionId, 'eligibleVoters', userId), {
      userId,
      electionId,
      eligible,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: eligible ? 'ALLOW_VOTER_ELIGIBILITY' : 'BLOCK_VOTER_ELIGIBILITY',
      targetType: 'user',
      targetId: userId,
      electionId,
      details: `Set eligibility=${eligible} for voter ${userId} in election ${electionId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAdmins(onData: (admins: AdminRecord[]) => void): Unsubscribe {
  const path = 'admins';
  return onSnapshot(
    collection(db, path),
    (snap) => onData(snap.docs.map((d) => d.data() as AdminRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeAdminInvites(onData: (invites: AdminInviteRecord[]) => void): Unsubscribe {
  const path = 'admin_invites';
  return onSnapshot(
    collection(db, path),
    (snap) => onData(snap.docs.map((d) => d.data() as AdminInviteRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function createOrInviteElectionAdmin(
  actor: AdminRecord,
  input: {
    email: string;
    fullName: string;
    assignedElectionIds: string[];
    permissions: AdminPermissions;
  }
): Promise<{ mode: 'promoted' | 'invited' }> {
  const emailLower = input.email.trim().toLowerCase();
  if (!emailLower || !emailLower.includes('@')) {
    throw new Error('Valid email address is required.');
  }
  const cleanName = clampString(input.fullName, 120);
  if (!cleanName) throw new Error('Full name is required.');

  const assigned = input.assignedElectionIds.filter((id) => isValidDocumentId(id)).slice(0, 50);

  // Check if a registered user already exists with this email
  const usersSnap = await getDocs(query(collection(db, 'users'), where('email', '==', emailLower), limit(1)));
  if (!usersSnap.empty) {
    const existingUser = usersSnap.docs[0].data() as UserProfile;
    const now = serverTimestamp();
    const path = `admins/${existingUser.uid}`;
    try {
      await setDoc(doc(db, 'admins', existingUser.uid), {
        uid: existingUser.uid,
        email: emailLower,
        fullName: cleanName,
        role: 'election_admin',
        status: 'active',
        assignedElectionIds: assigned,
        permissions: input.permissions,
        createdBy: actor.uid,
        createdAt: now,
        updatedAt: now,
      });
      await recordAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'CREATE_ADMIN',
        targetType: 'admin',
        targetId: existingUser.uid,
        details: `Created Election Admin account for ${emailLower}`,
      });
      return { mode: 'promoted' };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  // Otherwise create a pending invite that the user claims automatically on verified login
  const inviteId = generateSafeId('inv');
  const path = `admin_invites/${inviteId}`;
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'admin_invites', inviteId), {
      inviteId,
      email: emailLower,
      fullName: cleanName,
      role: 'election_admin',
      status: 'pending',
      assignedElectionIds: assigned,
      permissions: input.permissions,
      createdBy: actor.uid,
      createdAt: now,
      updatedAt: now,
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'INVITE_ADMIN',
      targetType: 'admin',
      targetId: inviteId,
      details: `Invited Election Admin ${emailLower}`,
    });
    return { mode: 'invited' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAdminRecord(
  actor: AdminRecord,
  targetUid: string,
  input: {
    fullName: string;
    role: AdminRole;
    status: AccountStatus;
    assignedElectionIds: string[];
    permissions: AdminPermissions;
  }
): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await updateDoc(doc(db, 'admins', targetUid), {
      fullName: clampString(input.fullName, 120),
      role: input.role,
      status: input.status,
      assignedElectionIds: input.assignedElectionIds.filter((id) => isValidDocumentId(id)).slice(0, 50),
      permissions: input.permissions,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_ADMIN_PERMISSIONS',
      targetType: 'admin',
      targetId: targetUid,
      details: `Updated admin ${targetUid} (status=${input.status}, elections=${input.assignedElectionIds.length})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAdminRecord(actor: AdminRecord, targetUid: string, targetEmail: string): Promise<void> {
  const path = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', targetUid));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REMOVE_ADMIN',
      targetType: 'admin',
      targetId: targetUid,
      details: `Removed admin account ${targetEmail}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function revokeAdminInvite(actor: AdminRecord, inviteId: string, email: string): Promise<void> {
  const path = `admin_invites/${inviteId}`;
  try {
    await deleteDoc(doc(db, 'admin_invites', inviteId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REVOKE_ADMIN_INVITE',
      targetType: 'admin',
      targetId: inviteId,
      details: `Revoked Election Admin invite for ${email}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeTallies(
  electionId: string,
  onData: (tallies: TallyRecord[]) => void
): Unsubscribe {
  const path = `elections/${electionId}/tallies`;
  return onSnapshot(
    collection(db, 'elections', electionId, 'tallies'),
    (snap) => onData(snap.docs.map((d) => d.data() as TallyRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeParticipationCount(
  electionId: string,
  onData: (participantCount: number) => void
): Unsubscribe {
  const path = `elections/${electionId}/participations`;
  return onSnapshot(
    collection(db, 'elections', electionId, 'participations'),
    (snap) => onData(snap.size),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeAuditLogs(onData: (logs: AuditLogRecord[]) => void): Unsubscribe {
  const path = 'audit_logs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as AuditLogRecord)),
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export async function loadSystemSettings(): Promise<SystemSettingsRecord | null> {
  const path = 'system_settings/global';
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'global'));
    return snap.exists() ? (snap.data() as SystemSettingsRecord) : null;
  } catch (error) {
    if (!auth.currentUser) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSystemSettings(
  actor: AdminRecord,
  input: {
    platformName: string;
    defaultLanguage: Language;
    maintenanceMode: boolean;
    supportTelegram?: string;
  }
): Promise<void> {
  const path = 'system_settings/global';
  const normalizedTelegram = normalizeTelegramUsername(input.supportTelegram);
  const storedTelegram = normalizedTelegram ? `@${normalizedTelegram}` : '';
  try {
    await setDoc(doc(db, 'system_settings', 'global'), {
      id: 'global',
      platformName: clampString(input.platformName || 'Vote.com', 80),
      defaultLanguage: input.defaultLanguage,
      maintenanceMode: input.maintenanceMode,
      supportTelegram: clampString(storedTelegram, 64),
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_SYSTEM_SETTINGS',
      targetType: 'system',
      targetId: 'global',
      details: `Updated system settings (maintenance=${input.maintenanceMode}, defaultLanguage=${input.defaultLanguage}, telegram=${storedTelegram || 'default'})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
