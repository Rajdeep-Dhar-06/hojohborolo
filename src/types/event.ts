export type UserRole = "admin" | "team";

export type StagePhase = "idle" | "presenting" | "voting" | "closed";

export interface UserSession {
  email: string;
  role: UserRole;
  displayName: string;
  teamId: string | null;
}

export interface TeamDTO {
  id: string;
  teamNumber: number;
  name: string;
  projectTitle: string;
  hasPresented: boolean;
  presentedAt: string | null;
}

export interface StageStateDTO {
  phase: StagePhase;
  currentTeamId: string | null;
  timerDurationMs: number;
  timerEndsAt: string | null;
  remainingMsWhenPaused: number | null;
  isPaused: boolean;
  leaderboardPublic: boolean;
  updatedAt: string;
}

export interface VoteProgressDTO {
  teamId: string;
  peerVotesCount: number;
  adminVotesCount: number;
  updatedAt: string;
}

export interface MyVoteDTO {
  targetTeamId: string;
  score: number;
  isDefault: boolean;
  updatedAt: string;
}

export interface LiveStateResponse {
  serverNow: number;
  effectivePhase: StagePhase;
  remainingMs: number;
  stageState: StageStateDTO;
  teams: TeamDTO[];
  progressByTeam: Record<string, VoteProgressDTO>;
  myVote: MyVoteDTO | null;
}

export interface LeaderboardEntry {
  rank: number;
  teamId: string;
  teamNumber: number;
  teamName: string;
  projectTitle: string;
  hasPresented: boolean;
  ocScore: number;
  peerScore: number;
  totalScore: number;
  adminVotesCount: number;
  peerVotesCount: number;
}

export interface LeaderboardResponse {
  public: boolean;
  entries: LeaderboardEntry[];
  updatedAt: string;
}

export interface AuditChecklistItem {
  teamId: string;
  teamNumber: number;
  teamName: string;
  status: "presenting" | "voted" | "pending";
  score: number | null;
  isDefault: boolean;
  updatedAt: string | null;
}

export interface AdminChecklistItem {
  email: string;
  displayName: string;
  status: "voted" | "pending";
  score: number | null;
  updatedAt: string | null;
}

export interface DetailedVoteRow {
  targetTeamId: string;
  targetTeamNumber: number;
  targetTeamName: string;
  voterRole: UserRole;
  voterLabel: string;
  voterEmail: string;
  score: number;
  isDefault: boolean;
  updatedAt: string;
}

export interface AdminAuditResponse {
  currentTeamId: string | null;
  teamChecklist: AuditChecklistItem[];
  adminChecklist: AdminChecklistItem[];
  detailedVotes: DetailedVoteRow[];
}
