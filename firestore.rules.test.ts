/**
 * Security Rules Specification & Verification Suite for Vote.com
 * Covers the Dirty Dozen adversarial payloads against firestore.rules.
 * Run with @firebase/rules-unit-testing against Firestore Emulator when local emulator is active.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Admin Spoof',
    targetPath: 'elections/elec_1',
    operation: 'create',
    payload: { id: 'elec_1', titleEn: 'Spoofed', status: 'active' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Promotion to Super Admin',
    targetPath: 'admins/attacker_uid',
    operation: 'create',
    payload: { uid: 'attacker_uid', role: 'super_admin', status: 'active' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on User Profile',
    targetPath: 'users/voter_1',
    operation: 'create',
    payload: { uid: 'voter_1', fullName: 'Voter', isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Voter Profile Creation',
    targetPath: 'users/unverified_voter',
    operation: 'create',
    payload: { uid: 'unverified_voter', email: 'unverified@example.com', emailVerified: false, authProvider: 'password' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Voting Limit Bypass',
    targetPath: 'elections/elec_1/participations/voter_1',
    operation: 'update',
    payload: { userId: 'voter_1', electionId: 'elec_1', voteCount: 2 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Ballot Read / Deanonymization Attempt',
    targetPath: 'elections/elec_1/ballots',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Ballot Modification Attempt',
    targetPath: 'elections/elec_1/ballots/ballot_uuid_1',
    operation: 'update',
    payload: { candidateId: 'cand_2' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphan Ballot Without Participation Sync',
    targetPath: 'elections/elec_1/ballots/ballot_uuid_2',
    operation: 'create',
    payload: { ballotId: 'ballot_uuid_2', electionId: 'elec_1', candidateId: 'cand_1' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Election Admin Deleting Election',
    targetPath: 'elections/elec_1',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unassigned Election Admin Editing Candidate',
    targetPath: 'elections/elec_unassigned/candidates/cand_1',
    operation: 'create',
    payload: { id: 'cand_1', electionId: 'elec_unassigned', nameEn: 'Unauthorized' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Disabled Voter Casting Ballot',
    targetPath: 'elections/elec_1/participations/disabled_voter',
    operation: 'create',
    payload: { userId: 'disabled_voter', electionId: 'elec_1', voteCount: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID Poisoning / Oversized Payload',
    targetPath: `elections/${'a'.repeat(256)}`,
    operation: 'create',
    payload: { id: 'a'.repeat(256), titleEn: 'x'.repeat(5000) },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Category Limit Exceeded (Two Male Candidates)',
    targetPath: 'elections/elec_cat_1/ballots/ballot_cat_1',
    operation: 'create',
    payload: {
      ballotId: 'ballot_cat_1',
      electionId: 'elec_cat_1',
      votingMode: 'category',
      selections: { cat_male: ['cand_m1', 'cand_m2'], cat_female: ['cand_f1'] },
      allCandidateIds: ['cand_m1', 'cand_m2', 'cand_f1'],
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Cross-Category Candidate Assignment Spoof',
    targetPath: 'elections/elec_cat_1/ballots/ballot_cat_2',
    operation: 'create',
    payload: {
      ballotId: 'ballot_cat_2',
      electionId: 'elec_cat_1',
      votingMode: 'category',
      selections: { cat_male: ['cand_m1'], cat_female: ['cand_m2'] },
      allCandidateIds: ['cand_m1', 'cand_m2'],
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Incomplete Category Ballot (Missing Female Category)',
    targetPath: 'elections/elec_cat_1/ballots/ballot_cat_3',
    operation: 'create',
    payload: {
      ballotId: 'ballot_cat_3',
      electionId: 'elec_cat_1',
      votingMode: 'category',
      selections: { cat_male: ['cand_m1'] },
      allCandidateIds: ['cand_m1'],
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Simple Ballot Mode Bypass Against Category Election',
    targetPath: 'elections/elec_cat_1/ballots/ballot_cat_4',
    operation: 'create',
    payload: {
      ballotId: 'ballot_cat_4',
      electionId: 'elec_cat_1',
      candidateId: 'cand_m1',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 17,
    name: 'Ballot Lock Read / Correlation Attempt',
    targetPath: 'elections/elec_1/ballot_locks',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 18,
    name: 'Forged Ballot Lock Without Matching Ballot',
    targetPath: 'elections/elec_1/ballot_locks/999',
    operation: 'create',
    payload: {
      seq: 999,
      electionId: 'elec_1',
      ballotId: 'forged_ballot_id',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 19,
    name: 'lastBallotId Correlation Injection on Election or Tally',
    targetPath: 'elections/elec_1/tallies/cand_1',
    operation: 'update',
    payload: {
      candidateId: 'cand_1',
      electionId: 'elec_1',
      voteCount: 2,
      lastBallotId: 'blt_leaked_correlation_id',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 20,
    name: 'Tally Stuffing Against Unvoted Candidate',
    targetPath: 'elections/elec_1/tallies/cand_unvoted',
    operation: 'update',
    payload: {
      candidateId: 'cand_unvoted',
      electionId: 'elec_1',
      voteCount: 10,
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 21,
    name: 'Replay Ballot Lock Without Fresh Participation Mutation',
    targetPath: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757/ballot_locks/2',
    operation: 'create',
    payload: {
      seq: 2,
      electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
      ballotId: 'blt_replay_attempt',
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 22,
    name: 'Regular User Self-Delete Attempt',
    targetPath: 'users/voter_1',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 23,
    name: 'Election Admin Deleting Voter Attempt',
    targetPath: 'users/voter_1',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 24,
    name: 'Super Admin Self-Delete Attempt',
    targetPath: 'users/super_admin_uid',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 25,
    name: 'Non-Super-Admin Election Admin or Cross-User Read Attempt on Private Voting History',
    targetPath: 'users/voter_1/voting_history/hist_1',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 26,
    name: 'Forged Voting History Receipt Without Atomic Participation Mutation',
    targetPath: 'users/voter_1/voting_history/hist_forged',
    operation: 'create',
    payload: {
      historyId: 'hist_forged',
      voterUid: 'voter_1',
      voterEmail: 'voter1@gmail.com',
      electionId: 'elec_1',
      electionTitleEn: 'Test Election',
      electionTitleMy: 'Test Election',
      votingMode: 'simple',
      votedCandidates: [{ candidateId: 'cand_1', candidateNameEn: 'Cand 1', candidateNameMy: 'Cand 1' }],
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 27,
    name: 'Email Spoof Injection on Voting History Receipt',
    targetPath: 'users/voter_1/voting_history/hist_spoof',
    operation: 'create',
    payload: {
      historyId: 'hist_spoof',
      voterUid: 'voter_1',
      voterEmail: 'someoneelse@gmail.com',
      electionId: 'elec_1',
      electionTitleEn: 'Test Election',
      electionTitleMy: 'Test Election',
      votingMode: 'simple',
      votedCandidates: [{ candidateId: 'cand_1', candidateNameEn: 'Cand 1', candidateNameMy: 'Cand 1' }],
    },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 28,
    name: 'Voting History Tampering Attempt',
    targetPath: 'users/voter_1/voting_history/hist_1',
    operation: 'update',
    payload: { voterEmail: 'spoof@gmail.com' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 29,
    name: 'Regular User or Election Admin Deleting Voting History Attempt',
    targetPath: 'users/voter_1/voting_history/hist_1',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
  },
];

export interface CategoryVotingTransactionSpec {
  electionId: string;
  userId: string;
  ballotId: string;
  seq: number;
  writes: Array<{
    order: number;
    path: string;
    operation: 'create' | 'update';
    ruleFunction: string;
    payload: Record<string, unknown>;
  }>;
}

export const CATEGORY_VOTING_TRANSACTION_SPEC: CategoryVotingTransactionSpec = {
  electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
  userId: 'HVJvuCxywQb0zdTc3T4nZR7Mgjc2',
  ballotId: 'blt_test_cat_tx_1',
  seq: 2,
  writes: [
    {
      order: 1,
      path: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757/participations/HVJvuCxywQb0zdTc3T4nZR7Mgjc2',
      operation: 'create',
      ruleFunction: 'canCreateParticipation',
      payload: {
        userId: 'HVJvuCxywQb0zdTc3T4nZR7Mgjc2',
        electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
        voteCount: 2,
        categoryCounts: {
          cat_c36a3f32508e43ef8b2ddea9bd983407: 1,
          cat_e917fb8ecbba47c3b59c151265674ca9: 1,
        },
        updatedAt: 'REQUEST_TIME',
      },
    },
    {
      order: 2,
      path: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757/ballots/blt_test_cat_tx_1',
      operation: 'create',
      ruleFunction: 'canCreateBallot',
      payload: {
        ballotId: 'blt_test_cat_tx_1',
        electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
        votingMode: 'category',
        selections: {
          cat_c36a3f32508e43ef8b2ddea9bd983407: ['cand_f042f24b1677492f9bc7fe909449a3fd'],
          cat_e917fb8ecbba47c3b59c151265674ca9: ['cand_f9b83db468314e348675e98f961817e4'],
        },
        allCandidateIds: [
          'cand_f042f24b1677492f9bc7fe909449a3fd',
          'cand_f9b83db468314e348675e98f961817e4',
        ],
        castAt: 'REQUEST_TIME',
      },
    },
    {
      order: 3,
      path: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757/ballot_locks/2',
      operation: 'create',
      ruleFunction: 'canCreateBallotLock',
      payload: {
        seq: 2,
        electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
        ballotId: 'blt_test_cat_tx_1',
        createdAt: 'REQUEST_TIME',
      },
    },
    {
      order: 4,
      path: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757/tallies/cand_f042f24b1677492f9bc7fe909449a3fd',
      operation: 'update',
      ruleFunction: 'canVoterUpdateTally',
      payload: {
        candidateId: 'cand_f042f24b1677492f9bc7fe909449a3fd',
        electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
        voteCount: 1,
        updatedAt: 'REQUEST_TIME',
      },
    },
    {
      order: 5,
      path: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757/tallies/cand_f9b83db468314e348675e98f961817e4',
      operation: 'update',
      ruleFunction: 'canVoterUpdateTally',
      payload: {
        candidateId: 'cand_f9b83db468314e348675e98f961817e4',
        electionId: 'elec_9dd06ad44c644d43be5f7dd5d8e79757',
        voteCount: 1,
        updatedAt: 'REQUEST_TIME',
      },
    },
    {
      order: 6,
      path: 'elections/elec_9dd06ad44c644d43be5f7dd5d8e79757',
      operation: 'update',
      ruleFunction: 'canVoterUpdateElection',
      payload: {
        totalVotes: 2,
        updatedAt: 'REQUEST_TIME',
      },
    },
  ],
};

function extractFunctionBody(rulesSource: string, fnName: string): string {
  const start = rulesSource.indexOf(`function ${fnName}(`);
  if (start === -1) {
    throw new Error(`Missing required rule helper function: ${fnName}`);
  }
  const openBrace = rulesSource.indexOf('{', start);
  let depth = 0;
  for (let i = openBrace; i < rulesSource.length; i++) {
    if (rulesSource[i] === '{') depth++;
    if (rulesSource[i] === '}') {
      depth--;
      if (depth === 0) {
        return rulesSource.slice(openBrace, i + 1);
      }
    }
  }
  throw new Error(`Unclosed rule helper function: ${fnName}`);
}

export function verifyCategoryVotingRulesContracts(rulesSource: string): {
  passed: boolean;
  checks: string[];
} {
  const checks: string[] = [];

  // 1. Verify all 6 write targets have valid helper coverage and acyclic getAfter() DAG
  const partFn = extractFunctionBody(rulesSource, 'canCreateParticipation');
  if (partFn.includes('getAfter(') || partFn.includes('existsAfter(')) {
    throw new Error('Cycle violation: canCreateParticipation must only read before-state.');
  }
  checks.push('Level 0a (participations): before-state only, zero getAfter');

  const ballotFn = extractFunctionBody(rulesSource, 'canCreateBallot');
  if (
    !ballotFn.includes('/participations/$(request.auth.uid)') ||
    !ballotFn.includes('partAfter.updatedAt == request.time') ||
    ballotFn.includes('/ballot_locks/') ||
    ballotFn.includes('/tallies/')
  ) {
    throw new Error('DAG or ownership violation in canCreateBallot.');
  }
  checks.push('Level 0b (ballots): bound to fresh participations write, acyclic');

  const lockFn = extractFunctionBody(rulesSource, 'canCreateBallotLock');
  if (
    !lockFn.includes('/ballots/$(incoming().ballotId)') ||
    !lockFn.includes('partAfter.updatedAt == request.time') ||
    lockFn.includes('/tallies/') ||
    lockFn.includes('getAfter(/databases/$(database)/documents/elections/$(electionId))')
  ) {
    throw new Error('DAG or ownership violation in canCreateBallotLock.');
  }
  checks.push('Level 1 (ballot_locks): bound to fresh ballot + participation, zero cycle with elections');

  const elecFn = extractFunctionBody(rulesSource, 'canVoterUpdateElection');
  if (
    !elecFn.includes('ballot_locks/$(nextTotalStr)') ||
    !elecFn.includes('!exists(lockPath)') ||
    !elecFn.includes('existsAfter(lockPath)') ||
    !elecFn.includes("affectedKeys().hasOnly(['totalVotes', 'updatedAt'])") ||
    elecFn.includes('lastBallotId')
  ) {
    throw new Error('Election update rule mismatch or lastBallotId regression in canVoterUpdateElection.');
  }
  checks.push('Level 2 (elections): anchored on ballot_locks/{nextTotal}, lastBallotId forbidden');

  const tallyUpdateFn = extractFunctionBody(rulesSource, 'canVoterUpdateTally');
  const tallyCreateFn = extractFunctionBody(rulesSource, 'canVoterCreateTally');
  if (
    !tallyUpdateFn.includes('/ballot_locks/$(seqStr)') ||
    !tallyUpdateFn.includes('/ballots/$(lockAfter.ballotId)') ||
    !tallyCreateFn.includes('/ballot_locks/$(seqStr)') ||
    tallyUpdateFn.includes('lastBallotId') ||
    tallyCreateFn.includes('lastBallotId')
  ) {
    throw new Error('Tally rule mismatch or lastBallotId regression in tally helpers.');
  }
  checks.push('Level 3 (tallies): anchored via elections -> ballot_locks/{seq} -> ballots, zero cycle');

  // 2. Verify ballot_locks/{seq} rejects all reads, updates, and deletes
  const lockBlockStart = rulesSource.indexOf('match /ballot_locks/{seq}');
  const lockBlockEnd = rulesSource.indexOf('match /tallies/{candidateId}');
  const lockBlock = rulesSource.slice(lockBlockStart, lockBlockEnd);
  if (!lockBlock.includes('allow read, update, delete: if false;')) {
    throw new Error('Privacy violation: ballot_locks/{seq} must deny read, update, and delete.');
  }
  checks.push('ballot_locks/{seq} denies read, update, delete');

  // 3. Verify 6-write transaction spec aligns with payload keys and schema
  if (CATEGORY_VOTING_TRANSACTION_SPEC.writes.length !== 6) {
    throw new Error('Expected 6 writes for 2-category Category Voting transaction.');
  }
  for (const w of CATEGORY_VOTING_TRANSACTION_SPEC.writes) {
    if ('lastBallotId' in w.payload) {
      throw new Error(`Unexpected lastBallotId in write ${w.path}`);
    }
  }
  checks.push('6-write Category Voting transaction payload contracts verified');

  // 4. Verify Admin-Controlled User Account Management rules
  const usersBlockStart = rulesSource.indexOf('match /users/{userId}');
  const usersBlockEnd = rulesSource.indexOf('match /admins/{adminId}');
  const usersBlock = rulesSource.slice(usersBlockStart, usersBlockEnd);
  if (
    !usersBlock.includes('allow delete: if isValidId(userId) && isSuperAdmin() && userId != request.auth.uid;') ||
    !usersBlock.includes("hasAnyAdminPermission('manageVoters') &&\n            userId != request.auth.uid")
  ) {
    throw new Error('User management rule violation: delete must require isSuperAdmin() and disallow self-delete/self-disable.');
  }
  checks.push('users/{userId} enforces Super-Admin-only delete and blocks self-delete/self-disable');

  const partBlockStart = rulesSource.indexOf('match /participations/{userId}');
  const partBlockEnd = rulesSource.indexOf('match /ballots/{ballotId}');
  const partBlock = rulesSource.slice(partBlockStart, partBlockEnd);
  if (!partBlock.includes('allow delete: if false;')) {
    throw new Error('Participations must remain non-deletable to preserve historical counts.');
  }
  checks.push('participations/{userId} denies delete to preserve historical counts');

  // 5. Verify Owner + Super Admin Voting History rules
  const histFn = extractFunctionBody(rulesSource, 'canCreateVotingHistory');
  if (
    !histFn.includes('/participations/$(userId)') ||
    !histFn.includes('partAfter.updatedAt == request.time') ||
    !histFn.includes('incoming().voterEmail.lower() == request.auth.token.email.lower()') ||
    histFn.includes('/ballots/')
  ) {
    throw new Error('Voting history rule violation: must bind atomically to participation + verified email without leaking ballotId.');
  }
  const histBlockStart = rulesSource.indexOf('match /voting_history/{historyId}');
  const histBlockEnd = rulesSource.indexOf('match /admins/{adminId}');
  const histBlock = rulesSource.slice(histBlockStart, histBlockEnd);
  if (
    !histBlock.includes('isOwner(userId)') ||
    !histBlock.includes('resource.data.voterUid == request.auth.uid') ||
    !histBlock.includes('allow update: if false;') ||
    !histBlock.includes('allow delete: if isValidId(userId) && isValidId(historyId) && isSuperAdmin() && userId != request.auth.uid;') ||
    histBlock.includes('isActiveAdmin')
  ) {
    throw new Error('Privacy violation: users/{userId}/voting_history must restrict reads to owner/Super Admin, deny updates, and restrict delete strictly to non-self Super Admin.');
  }

  const cgHistStart = rulesSource.indexOf('match /{path=**}/voting_history/{historyId}');
  const cgHistEnd = rulesSource.indexOf('match /system_settings/{settingId}');
  if (cgHistStart === -1 || cgHistEnd === -1 || cgHistStart > cgHistEnd) {
    throw new Error('Missing Super Admin collectionGroup rule for voting_history.');
  }
  const cgHistBlock = rulesSource.slice(cgHistStart, cgHistEnd);
  if (
    !cgHistBlock.includes('allow get, list: if isSuperAdmin();') ||
    cgHistBlock.includes('isSignedIn') ||
    cgHistBlock.includes('isActiveAdmin') ||
    cgHistBlock.includes('allow write') ||
    cgHistBlock.includes('allow create') ||
    cgHistBlock.includes('allow update') ||
    cgHistBlock.includes('allow delete')
  ) {
    throw new Error('Security violation: collectionGroup voting_history must restrict reads strictly to isSuperAdmin() with no writes.');
  }
  checks.push('voting_history enforces owner + Super Admin reads, no updates, Super-Admin-only account-purge delete, and atomic participation sync');

  const settingsFn = extractFunctionBody(rulesSource, 'isValidSystemSettings');
  const settingsBlockStart = rulesSource.indexOf('match /system_settings/{settingId}');
  const settingsBlock = rulesSource.slice(settingsBlockStart);
  if (
    !settingsFn.includes("'supportTelegram'") ||
    !settingsBlock.includes("allow get: if isValidId(settingId) && (settingId == 'global' || isSignedIn());") ||
    !settingsBlock.includes('allow list: if false;') ||
    !settingsBlock.includes('isSuperAdmin()')
  ) {
    throw new Error('SystemSettings rule violation: must allow public get on global, deny list, validate supportTelegram, and restrict writes to isSuperAdmin().');
  }
  checks.push('system_settings allows public global get, denies list, validates supportTelegram, and restricts writes to Super Admin');

  return { passed: true, checks };
}


