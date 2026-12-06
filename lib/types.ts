export type Language = 'en' | 'my';

export type ElectionStatus = 'upcoming' | 'active' | 'ended';
export type EligibilityMode = 'all_verified' | 'restricted';
export type VotingMode = 'simple' | 'category';
export type AccountStatus = 'active' | 'disabled';
export type AdminRole = 'super_admin' | 'election_admin';
export type AuthProviderKind = 'password' | 'google';
export type IdentityVerificationLevel = 'email_verified' | 'kyc_verified';

export interface AdminPermissions {
  viewElection: boolean;
  editElection: boolean;
  manageCandidates: boolean;
  manageVoters: boolean;
  startVoting: boolean;
  stopVoting: boolean;
  viewResults: boolean;
  exportResults: boolean;
}

export const DEFAULT_ELECTION_ADMIN_PERMISSIONS: AdminPermissions = {
  viewElection: true,
  editElection: false,
  manageCandidates: false,
  manageVoters: false,
  startVoting: false,
  stopVoting: false,
  viewResults: false,
  exportResults: false,
};

export const FULL_ADMIN_PERMISSIONS: AdminPermissions = {
  viewElection: true,
  editElection: true,
  manageCandidates: true,
  manageVoters: true,
  startVoting: true,
  stopVoting: true,
  viewResults: true,
  exportResults: true,
};

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  authProvider: AuthProviderKind;
  status: AccountStatus;
  language: Language;
  identityVerificationLevel: IdentityVerificationLevel;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminRecord {
  uid: string;
  email: string;
  fullName: string;
  role: AdminRole;
  status: AccountStatus;
  assignedElectionIds: string[];
  permissions: AdminPermissions;
  inviteId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminInviteRecord {
  inviteId: string;
  email: string;
  fullName: string;
  role: 'election_admin';
  status: 'pending' | 'accepted' | 'revoked';
  assignedElectionIds: string[];
  permissions: AdminPermissions;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ElectionCategoryRecord {
  id: string;
  electionId: string;
  nameEn: string;
  nameMy: string;
  requiredSelections: number;
  displayOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ElectionCategoryInput {
  id: string;
  nameEn: string;
  nameMy: string;
  requiredSelections: number;
  displayOrder: number;
}

export interface ElectionRecord {
  id: string;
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
  categoryIds?: string[];
  categoryRequirements?: Record<string, number>;
  eligibilityMode: EligibilityMode;
  totalVotes: number;
  /** @deprecated Legacy optional field; no longer written to preserve temporal privacy. */
  lastBallotId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CandidateRecord {
  id: string;
  electionId: string;
  nameEn: string;
  nameMy: string;
  descriptionEn: string;
  descriptionMy: string;
  photoUrl: string;
  displayOrder: number;
  categoryId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ParticipationRecord {
  userId: string;
  electionId: string;
  voteCount: number;
  categoryCounts?: Record<string, number>;
  updatedAt?: unknown;
}

export interface TallyRecord {
  candidateId: string;
  electionId: string;
  voteCount: number;
  /** @deprecated Legacy optional field; no longer written to preserve temporal privacy. */
  lastBallotId?: string;
  categoryId?: string;
  updatedAt?: unknown;
}

export interface BallotLockRecord {
  seq: number;
  electionId: string;
  ballotId: string;
  createdAt?: unknown;
}

export interface EligibleVoterRecord {
  userId: string;
  electionId: string;
  eligible: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AuditLogRecord {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: string;
  targetType: 'election' | 'candidate' | 'user' | 'admin' | 'results' | 'system';
  targetId: string;
  electionId?: string;
  details: string;
  createdAt?: unknown;
}

export interface SystemSettingsRecord {
  id: string;
  platformName: string;
  defaultLanguage: Language;
  maintenanceMode: boolean;
  supportTelegram?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface VotedCandidateSnapshot {
  candidateId: string;
  candidateNameEn: string;
  candidateNameMy: string;
  categoryId?: string;
  categoryNameEn?: string;
  categoryNameMy?: string;
}

export interface VotingHistoryRecord {
  historyId: string;
  voterUid: string;
  voterEmail: string;
  electionId: string;
  electionTitleEn: string;
  electionTitleMy: string;
  votingMode: VotingMode;
  votedCandidates: VotedCandidateSnapshot[];
  castAt?: unknown;
}

