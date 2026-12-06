# Vote.com Security Specification

## 1. Data Invariants
1. **Secret Ballot Separation**: `/elections/{electionId}/ballots/{ballotId}` must NEVER contain `userId`, `email`, or any voter identifier, and direct client reads (`get`, `list`), updates, and deletes on `ballots` are unconditionally denied (`allow read, update, delete: if false;`).
2. **Participation Isolation**: `/elections/{electionId}/participations/{userId}` must ONLY track `userId`, `electionId`, `voteCount`, optional `categoryCounts` (counts per category, zero candidate IDs), and `updatedAt` — never `candidateId` or `ballotId`.
3. **Atomic Vote Integrity & Temporal Unlinkability**:
   - In **Simple Voting**, every vote submission runs inside a `runTransaction()` that atomically creates an anonymous ballot, creates a write-once unreadable sequence lock `/elections/{electionId}/ballot_locks/{seq}` (`allow read, update, delete: if false;`, storing only `seq`, `electionId`, `ballotId`, `createdAt`), increments `participations/{uid}.voteCount` (strictly `<= election.votingLimit`), increments `tallies/{candidateId}.voteCount` by `1`, and increments `elections/{electionId}.totalVotes` by `1`.
   - In **Category-Based Voting**, every vote submission runs inside a `runTransaction()` that atomically creates a single anonymous category ballot containing exact per-category selections (`selections` matching `election.categoryIds` and `election.categoryRequirements`), creates `ballot_locks/{seq}` where `seq == existing.totalVotes + election.votingLimit`, creates `participations/{uid}` once with `voteCount == election.votingLimit` and `categoryCounts == election.categoryRequirements`, verifies every candidate exists in `candidates/{candidateId}` with matching `categoryId`, increments each selected candidate's `tallies/{candidateId}.voteCount` by `1`, and increments `elections/{electionId}.totalVotes` by `election.votingLimit`.
   - Neither `elections/{electionId}` nor `tallies/{candidateId}` accepts new `lastBallotId` writes, eliminating public/admin temporal correlation between ballot IDs and `participations.updatedAt`.
4. **Category Rule Integrity**: In Category-Based Voting (`votingMode == 'category'`), `election.votingLimit` must equal the sum of all `categoryRequirements`. Categories cannot be added, modified, or removed, and candidate `categoryId` assignments cannot be changed once voting starts (`status != 'upcoming'` or `totalVotes > 0`).
5. **Role & Privilege Isolation**: Users cannot self-assign `super_admin` or `election_admin` roles in `/users/{uid}` or `/admins/{uid}`. Only the bootstrapped Super Admin (`zzue8102002@gmail.com` with `email_verified == true`) or an active `super_admin` can create, edit, disable, or delete `admins` and `elections`.
6. **Election-Scoped Permissions**: Election Admins can access ONLY elections listed in `assignedElectionIds` and perform ONLY actions permitted by their 8 granular permission flags (`viewElection`, `editElection`, `manageCandidates`, `manageVoters`, `startVoting`, `stopVoting`, `viewResults`, `exportResults`).
7. **Mandatory Verified Email Enforcement**: Every voter and administrator operation requires `request.auth.token.email_verified == true`.
8. **PII Isolation**: `/users/{userId}` containing `email` and `fullName` is readable only by the owner (`userId == request.auth.uid`) or active administrators holding `manageVoters` permission.
9. **Immutable Audit Trail**: `/audit_logs/{logId}` is append-only (`create` by active admins matching `actorUid == request.auth.uid`, `update/delete` denied).
10. **Admin-Controlled User Account Management**: Regular users have zero self-service account deletion UI or API endpoints. Only active `super_admin` users can delete `/users/{userId}` and `/users/{userId}/voting_history/{historyId}` (excluding self-deletion), while `election_admin` users with `manageVoters` cannot delete users. Account deletion purges all personal profile, email, voting history receipts, eligibility overrides, invites, and non-super-admin records without storing the deleted email in `DELETE_USER` audit details, while leaving `ballots`, `ballot_locks`, `tallies`, `participations`, and `elections.totalVotes` untouched. Deleted accounts cannot sign back in until recreated first via Create Account.

## 2. Adversarial Payloads ("Dirty Dozen" + Category & Lock Attacks)
1. **Unverified Email Spoof**: `{ "email": "zzue8102002@gmail.com", "email_verified": false }` attempting admin write -> `PERMISSION_DENIED`.
2. **Self-Promotion to Admin**: Regular Google Sign-In or Email/Password user creating `/admins/{ownUid}` with `{ "role": "super_admin" }` without an invitation -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on User**: Creating `/users/{uid}` with extra field `{ "isAdmin": true }` -> `PERMISSION_DENIED`.
4. **Unverified Voter Profile / Email Mismatch**: Unverified user (`email_verified == false`) or mismatched email attempting to create `/users/{uid}` -> `PERMISSION_DENIED`.
5. **Vote Limit Bypass**: Submitting a ballot where `participations/{uid}.voteCount` becomes `2` when `election.votingLimit == 1` -> `PERMISSION_DENIED`.
6. **Ballot Deanonymization Attempt**: Authenticated user or Election Admin attempting `get` or `list` on `/elections/{id}/ballots` -> `PERMISSION_DENIED`.
7. **Ballot Tampering / Deletion**: Voter attempting `update` or `delete` on `/elections/{id}/ballots/{ballotId}` -> `PERMISSION_DENIED`.
8. **Orphan Ballot Creation**: Voter creating `/elections/{id}/ballots/{ballotId}` outside an atomic transaction without updating `participations/{uid}` -> `PERMISSION_DENIED`.
9. **Election Admin Privilege Escalation**: Election Admin attempting to create or delete `/elections/{id}` or modify `/admins/{ownUid}` -> `PERMISSION_DENIED`.
10. **Cross-Election Admin Access**: Election Admin assigned to `election_A` attempting to edit candidates in `election_B` -> `PERMISSION_DENIED`.
11. **Disabled Voter Ballot Submission**: User with `users/{uid}.status == 'disabled'` attempting to vote in an active election -> `PERMISSION_DENIED`.
12. **Path / Resource Poisoning**: Client sending a 2KB document ID or 500KB string in `titleEn` -> `PERMISSION_DENIED`.
13. **Two Male Candidates in 1-Male/1-Female Election**: Submitting `{ selections: { cat_male: [cand_m1, cand_m2], cat_female: [cand_f1] } }` -> `PERMISSION_DENIED`.
14. **Cross-Category Candidate Spoof**: Placing a Male candidate ID inside `cat_female` (`selections: { cat_male: [cand_m1], cat_female: [cand_m2] }`) -> `PERMISSION_DENIED`.
15. **Incomplete Category Submission**: Submitting `{ selections: { cat_male: [cand_m1] } }` when `cat_female` is required -> `PERMISSION_DENIED`.
16. **Simple Ballot Bypass on Category Election**: Submitting a single-candidate simple ballot against an election with `votingMode == 'category'` -> `PERMISSION_DENIED`.
17. **Ballot Lock Read / Deanonymization Attempt**: Any user or admin attempting `get` or `list` on `/elections/{id}/ballot_locks` -> `PERMISSION_DENIED`.
18. **Forged Ballot Lock Sequence**: Creating `/elections/{id}/ballot_locks/{seq}` with mismatched `seq` or without a matching new `ballots/{ballotId}` -> `PERMISSION_DENIED`.
19. **lastBallotId Correlation Injection**: Writing `lastBallotId` onto `/elections/{id}` or `/elections/{id}/tallies/{candidateId}` -> `PERMISSION_DENIED`.
20. **Tally Stuffing Against Unvoted Candidate**: Incrementing `/elections/{id}/tallies/{cand_other}` when `ballot_locks/{seq}` points to a ballot for `cand_1` -> `PERMISSION_DENIED`.
21. **Ballot Lock Replay Without Fresh Participation Write**: Creating `/elections/{id}/ballot_locks/{seq}` or `/elections/{id}/ballots/{ballotId}` when `participations/{uid}.updatedAt != request.time` -> `PERMISSION_DENIED`.
22. **Regular User Self-Delete**: Regular voter attempting `delete` on `/users/{ownUid}` -> `PERMISSION_DENIED`.
23. **Election Admin Deleting User**: Election Admin (even with `manageVoters`) attempting `delete` on `/users/{voterUid}` -> `PERMISSION_DENIED`.
24. **Super Admin Self-Delete or Self-Disable**: Super Admin attempting `delete` or admin-status `update` on `/users/{ownUid}` -> `PERMISSION_DENIED`.
