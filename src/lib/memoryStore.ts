import {
  PRESENTATION_DURATION_MS,
  VOTING_DURATION_MS,
  VOTING_NETWORK_GRACE_MS,
} from "@/config/event";
import { ADMIN_ROSTER, TEAM_ROSTER } from "@/config/roster";
import {
  aggregateLeaderboard,
  computeRemainingMs,
  getEffectivePhase,
  isVotingWindowOpen,
  validateVoteSubmission,
  type VoteRecord,
} from "@/lib/scoring";
import { buildVoterKey } from "@/lib/stateBuilder";
import type {
  AdminAuditResponse,
  AdminChecklistItem,
  AuditChecklistItem,
  DetailedVoteRow,
  LeaderboardResponse,
  LiveStateResponse,
  MyVoteDTO,
  StageStateDTO,
  TeamDTO,
  UserRole,
  UserSession,
  VoteProgressDTO,
} from "@/types/event";

export interface MemoryAccount {
  email: string;
  role: UserRole;
  display_name: string;
  team_id: string | null;
  access_code: string;
}

interface MemoryVote {
  targetTeamId: string;
  voterKey: string;
  voterRole: UserRole;
  voterTeamId: string | null;
  voterEmail: string;
  score: number;
  updatedAt: string;
}

interface MemoryState {
  teams: TeamDTO[];
  accounts: Map<string, MemoryAccount>;
  stageState: StageStateDTO;
  votes: Map<string, MemoryVote>; // key: `${targetTeamId}::${voterKey}`
}

export type StageActionInput =
  | { action: "select_team"; teamId: string }
  | { action: "pause" }
  | { action: "resume" }
  | { action: "reset_timer" }
  | {
      action: "start_voting";
      expectedPhase?: "presenting" | "closed" | "idle";
      expectedTeamId?: string;
    }
  | { action: "force_close" }
  | { action: "close_if_expired"; expectedTeamId?: string }
  | { action: "reopen_voting" }
  | { action: "clear_podium" }
  | { action: "toggle_auto_open"; enabled: boolean }
  | { action: "toggle_leaderboard"; isPublic: boolean }
  | { action: "reset_all" };

export function isMemoryDbEnabled(): boolean {
  return (
    !process.env.MONGODB_URI?.trim() &&
    process.env.USE_MEMORY_DB === "true"
  );
}

function buildInitialState(): MemoryState {
  const nowIso = new Date().toISOString();
  const teams: TeamDTO[] = TEAM_ROSTER.map((t) => ({
    id: t.id,
    teamNumber: t.teamNumber,
    name: t.name,
    projectTitle: t.projectTitle,
    hasPresented: false,
    presentedAt: null,
  }));

  const accounts = new Map<string, MemoryAccount>();
  for (const admin of ADMIN_ROSTER) {
    const email = admin.email.trim().toLowerCase();
    accounts.set(email, {
      email,
      role: "admin",
      display_name: admin.displayName,
      team_id: null,
      access_code: admin.accessCode.trim(),
    });
  }
  for (const team of TEAM_ROSTER) {
    const email = team.leaderEmail.trim().toLowerCase();
    accounts.set(email, {
      email,
      role: "team",
      display_name: team.leaderName,
      team_id: team.id,
      access_code: team.accessCode.trim(),
    });
  }

  return {
    teams,
    accounts,
    stageState: {
      phase: "idle",
      currentTeamId: null,
      timerDurationMs: PRESENTATION_DURATION_MS,
      timerEndsAt: null,
      remainingMsWhenPaused: null,
      isPaused: false,
      autoOpenVoting: true,
      leaderboardPublic: false,
      updatedAt: nowIso,
    },
    votes: new Map<string, MemoryVote>(),
  };
}

const globalForMemory = globalThis as unknown as {
  __hojohboroloMemoryState?: MemoryState;
};

function getStore(): MemoryState {
  if (!globalForMemory.__hojohboroloMemoryState) {
    globalForMemory.__hojohboroloMemoryState = buildInitialState();
  }
  return globalForMemory.__hojohboroloMemoryState;
}

export const memoryStore = {
  resetForTest(): void {
    globalForMemory.__hojohboroloMemoryState = buildInitialState();
  },

  findAccount(email: string): MemoryAccount | null {
    return getStore().accounts.get(email.trim().toLowerCase()) ?? null;
  },

  getLiveState(session: UserSession | null): LiveStateResponse {
    const store = getStore();
    const serverNow = Date.now();

    // Server-side lazy finalization: once voting + network grace expires, finalize round
    const stage = store.stageState;
    if (
      stage.phase === "voting" &&
      !stage.isPaused &&
      stage.timerEndsAt !== null
    ) {
      const endsAtMs = Date.parse(stage.timerEndsAt);
      if (!Number.isNaN(endsAtMs) && serverNow >= endsAtMs + VOTING_NETWORK_GRACE_MS) {
        const nowIso = new Date(serverNow).toISOString();
        stage.phase = "closed";
        stage.timerEndsAt = null;
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        if (stage.currentTeamId) {
          const team = store.teams.find((t) => t.id === stage.currentTeamId);
          if (team) {
            team.hasPresented = true;
            team.presentedAt = team.presentedAt ?? nowIso;
          }
        }
      }
    }

    const stageState = { ...store.stageState };
    const effectivePhase = getEffectivePhase(stageState, serverNow);
    const remainingMs = computeRemainingMs(stageState, serverNow);

    const progressByTeam: Record<string, VoteProgressDTO> = {};
    for (const team of store.teams) {
      progressByTeam[team.id] = {
        teamId: team.id,
        peerVotesCount: 0,
        adminVotesCount: 0,
        updatedAt: stageState.updatedAt,
      };
    }

    for (const vote of store.votes.values()) {
      const bucket = progressByTeam[vote.targetTeamId];
      if (!bucket) continue;
      if (vote.voterRole === "team") {
        bucket.peerVotesCount += 1;
      } else {
        bucket.adminVotesCount += 1;
      }
      if (vote.updatedAt > bucket.updatedAt) {
        bucket.updatedAt = vote.updatedAt;
      }
    }

    let myVote: MyVoteDTO | null = null;
    if (session && stageState.currentTeamId) {
      const voterKey = buildVoterKey(session);
      const found = store.votes.get(
        `${stageState.currentTeamId}::${voterKey}`
      );
      if (found) {
        myVote = {
          targetTeamId: found.targetTeamId,
          score: found.score,
          updatedAt: found.updatedAt,
        };
      }
    }

    return {
      serverNow,
      effectivePhase,
      remainingMs,
      stageState,
      teams: store.teams.map((t) => ({ ...t })),
      progressByTeam,
      myVote,
    };
  },

  submitVote(
    session: UserSession,
    targetTeamId: string,
    score: number
  ):
    | { ok: true; targetTeamId: string; score: number; updatedAt: string }
    | { ok: false; status: number; error: string } {
    const store = getStore();
    const validation = validateVoteSubmission({
      role: session.role,
      voterTeamId: session.teamId,
      targetTeamId,
      score,
    });
    if (!validation.ok) {
      return validation;
    }

    const targetExists = store.teams.some((t) => t.id === targetTeamId);
    if (!targetExists) {
      return {
        ok: false,
        status: 404,
        error: "Target team not found.",
      };
    }

    const serverNow = Date.now();
    const stage = store.stageState;

    if (session.role === "team") {
      if (stage.currentTeamId !== targetTeamId) {
        return {
          ok: false,
          status: 409,
          error: "This team is no longer on the active voting podium.",
        };
      }

      if (!isVotingWindowOpen(stage, serverNow, VOTING_NETWORK_GRACE_MS)) {
        return {
          ok: false,
          status: 403,
          error: stage.isPaused
            ? "Voting is currently paused by an admin."
            : "Voting lines are closed.",
        };
      }
    }

    const voterKey = buildVoterKey(session);
    const updatedAt = new Date(serverNow).toISOString();

    store.votes.set(`${targetTeamId}::${voterKey}`, {
      targetTeamId,
      voterKey,
      voterRole: session.role,
      voterTeamId: session.role === "team" ? session.teamId : null,
      voterEmail: session.email,
      score: validation.score,
      updatedAt,
    });

    return {
      ok: true,
      targetTeamId,
      score: validation.score,
      updatedAt,
    };
  },

  getLeaderboard(session: UserSession | null): LeaderboardResponse {
    const store = getStore();
    const isPublic = store.stageState.leaderboardPublic;
    const updatedAt = store.stageState.updatedAt;

    if (session?.role !== "admin" && !isPublic) {
      return {
        public: false,
        entries: [],
        updatedAt,
      };
    }

    const voteRecords: VoteRecord[] = Array.from(store.votes.values()).map(
      (v) => ({
        targetTeamId: v.targetTeamId,
        voterKey: v.voterKey,
        voterRole: v.voterRole,
        voterTeamId: v.voterTeamId,
        score: v.score,
      })
    );

    const entries = aggregateLeaderboard(store.teams, voteRecords);
    return {
      public: isPublic,
      entries,
      updatedAt,
    };
  },

  applyStageAction(
    session: UserSession,
    payload: StageActionInput
  ):
    | { ok: true; state: LiveStateResponse }
    | { ok: false; status: number; error: string } {
    const store = getStore();
    const serverNow = Date.now();
    const nowIso = new Date(serverNow).toISOString();
    const stage = store.stageState;

    switch (payload.action) {
      case "select_team": {
        const team = store.teams.find((t) => t.id === payload.teamId);
        if (!team) {
          return { ok: false, status: 404, error: "Selected team not found." };
        }
        stage.phase = "presenting";
        stage.currentTeamId = team.id;
        stage.timerDurationMs = PRESENTATION_DURATION_MS;
        stage.timerEndsAt = new Date(
          serverNow + PRESENTATION_DURATION_MS
        ).toISOString();
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        break;
      }

      case "pause": {
        if (stage.phase !== "presenting" && stage.phase !== "voting") {
          return {
            ok: false,
            status: 400,
            error: "Timer can only be paused while presenting or voting.",
          };
        }
        if (stage.isPaused) break;
        const endsAtMs = stage.timerEndsAt
          ? Date.parse(stage.timerEndsAt)
          : serverNow;
        stage.remainingMsWhenPaused = Math.max(0, Math.round(endsAtMs - serverNow));
        stage.timerEndsAt = null;
        stage.isPaused = true;
        stage.updatedAt = nowIso;
        break;
      }

      case "resume": {
        if (stage.phase !== "presenting" && stage.phase !== "voting") {
          return {
            ok: false,
            status: 400,
            error: "No active timer to resume.",
          };
        }
        if (!stage.isPaused) break;
        const remaining = Math.max(0, stage.remainingMsWhenPaused ?? 0);
        stage.timerEndsAt = new Date(serverNow + remaining).toISOString();
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        break;
      }

      case "reset_timer": {
        if (stage.phase !== "presenting" && stage.phase !== "voting") {
          return {
            ok: false,
            status: 400,
            error: "Start a presentation or voting round before resetting.",
          };
        }
        const duration =
          stage.phase === "presenting"
            ? PRESENTATION_DURATION_MS
            : VOTING_DURATION_MS;
        stage.timerDurationMs = duration;
        stage.timerEndsAt = new Date(serverNow + duration).toISOString();
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        break;
      }

      case "start_voting": {
        if (!stage.currentTeamId) {
          return {
            ok: false,
            status: 400,
            error: "Select a presenting team before opening voting.",
          };
        }
        if (
          payload.expectedPhase &&
          stage.phase !== payload.expectedPhase
        ) {
          break;
        }
        if (
          payload.expectedTeamId &&
          stage.currentTeamId !== payload.expectedTeamId
        ) {
          break;
        }
        stage.phase = "voting";
        stage.timerDurationMs = VOTING_DURATION_MS;
        stage.timerEndsAt = new Date(
          serverNow + VOTING_DURATION_MS
        ).toISOString();
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        break;
      }

      case "force_close": {
        if (!stage.currentTeamId) {
          return {
            ok: false,
            status: 400,
            error: "No team is currently on the podium.",
          };
        }
        stage.phase = "closed";
        stage.timerEndsAt = null;
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        const team = store.teams.find((t) => t.id === stage.currentTeamId);
        if (team) {
          team.hasPresented = true;
          team.presentedAt = team.presentedAt ?? nowIso;
        }
        break;
      }

      case "close_if_expired": {
        if (
          stage.phase === "voting" &&
          !stage.isPaused &&
          stage.timerEndsAt !== null &&
          (!payload.expectedTeamId ||
            stage.currentTeamId === payload.expectedTeamId)
        ) {
          const endsAtMs = Date.parse(stage.timerEndsAt);
          if (serverNow >= endsAtMs) {
            stage.phase = "closed";
            stage.timerEndsAt = null;
            stage.remainingMsWhenPaused = null;
            stage.isPaused = false;
            stage.updatedAt = nowIso;
            const team = store.teams.find((t) => t.id === stage.currentTeamId);
            if (team) {
              team.hasPresented = true;
              team.presentedAt = team.presentedAt ?? nowIso;
            }
          }
        }
        break;
      }

      case "reopen_voting": {
        if (!stage.currentTeamId) {
          return {
            ok: false,
            status: 400,
            error: "Select a team before reopening voting.",
          };
        }
        stage.phase = "voting";
        stage.timerDurationMs = VOTING_DURATION_MS;
        stage.timerEndsAt = new Date(
          serverNow + VOTING_DURATION_MS
        ).toISOString();
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        break;
      }

      case "clear_podium": {
        if (
          stage.currentTeamId &&
          (stage.phase === "voting" || stage.phase === "closed")
        ) {
          const team = store.teams.find((t) => t.id === stage.currentTeamId);
          if (team) {
            team.hasPresented = true;
            team.presentedAt = team.presentedAt ?? nowIso;
          }
        }
        stage.phase = "idle";
        stage.currentTeamId = null;
        stage.timerDurationMs = PRESENTATION_DURATION_MS;
        stage.timerEndsAt = null;
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.updatedAt = nowIso;
        break;
      }

      case "toggle_auto_open": {
        stage.autoOpenVoting = payload.enabled;
        stage.updatedAt = nowIso;
        break;
      }

      case "toggle_leaderboard": {
        stage.leaderboardPublic = payload.isPublic;
        stage.updatedAt = nowIso;
        break;
      }

      case "reset_all": {
        store.votes.clear();
        for (const team of store.teams) {
          team.hasPresented = false;
          team.presentedAt = null;
        }
        stage.phase = "idle";
        stage.currentTeamId = null;
        stage.timerDurationMs = PRESENTATION_DURATION_MS;
        stage.timerEndsAt = null;
        stage.remainingMsWhenPaused = null;
        stage.isPaused = false;
        stage.autoOpenVoting = true;
        stage.leaderboardPublic = false;
        stage.updatedAt = nowIso;
        break;
      }
    }

    return { ok: true, state: this.getLiveState(session) };
  },

  getAudit(): AdminAuditResponse {
    const store = getStore();
    const currentTeamId = store.stageState.currentTeamId;
    const teamById = new Map(store.teams.map((t) => [t.id, t]));

    const currentTeamVotesByTeamId = new Map<string, MemoryVote>();
    const currentTeamVotesByAdminEmail = new Map<string, MemoryVote>();

    const detailedVotes: DetailedVoteRow[] = [];

    const sortedVotes = Array.from(store.votes.values()).sort((a, b) => {
      const ta = teamById.get(a.targetTeamId)?.teamNumber ?? 0;
      const tb = teamById.get(b.targetTeamId)?.teamNumber ?? 0;
      if (ta !== tb) return ta - tb;
      if (a.voterRole !== b.voterRole) {
        return a.voterRole === "admin" ? -1 : 1;
      }
      return a.voterEmail.localeCompare(b.voterEmail);
    });

    for (const v of sortedVotes) {
      if (currentTeamId && v.targetTeamId === currentTeamId) {
        if (v.voterRole === "team" && v.voterTeamId) {
          currentTeamVotesByTeamId.set(v.voterTeamId, v);
        } else if (v.voterRole === "admin") {
          currentTeamVotesByAdminEmail.set(v.voterEmail.toLowerCase(), v);
        }
      }

      const targetTeam = teamById.get(v.targetTeamId);
      const voterTeam = v.voterTeamId ? teamById.get(v.voterTeamId) : null;
      const voterAccount = store.accounts.get(v.voterEmail.toLowerCase());

      detailedVotes.push({
        targetTeamId: v.targetTeamId,
        targetTeamNumber: targetTeam?.teamNumber ?? 0,
        targetTeamName: targetTeam?.name ?? v.targetTeamId,
        voterRole: v.voterRole,
        voterLabel:
          v.voterRole === "admin"
            ? voterAccount?.display_name ?? v.voterEmail
            : voterTeam?.name ?? v.voterEmail,
        voterEmail: v.voterEmail,
        score: v.score,
        updatedAt: v.updatedAt,
      });
    }

    const teamChecklist: AuditChecklistItem[] = store.teams.map((t) => {
      if (currentTeamId === t.id) {
        return {
          teamId: t.id,
          teamNumber: t.teamNumber,
          teamName: t.name,
          status: "presenting",
          updatedAt: null,
        };
      }
      const found = currentTeamVotesByTeamId.get(t.id);
      return {
        teamId: t.id,
        teamNumber: t.teamNumber,
        teamName: t.name,
        status: found ? "voted" : "pending",
        updatedAt: found?.updatedAt ?? null,
      };
    });

    const admins = Array.from(store.accounts.values())
      .filter((a) => a.role === "admin")
      .sort((a, b) => a.email.localeCompare(b.email));

    const adminChecklist: AdminChecklistItem[] = admins.map((a) => {
      const found = currentTeamVotesByAdminEmail.get(a.email.toLowerCase());
      return {
        email: a.email,
        displayName: a.display_name,
        status: found ? "voted" : "pending",
        score: found ? found.score : null,
        updatedAt: found?.updatedAt ?? null,
      };
    });

    return {
      currentTeamId,
      teamChecklist,
      adminChecklist,
      detailedVotes,
    };
  },

  getExportRows(): {
    teams: TeamDTO[];
    votes: Array<{
      target_team_id: string;
      target_team_name: string;
      voter_key: string;
      voter_role: UserRole;
      voter_team_id: string | null;
      voter_team_name: string | null;
      voter_email: string;
      score: number;
      updated_at: string;
    }>;
  } {
    const store = getStore();
    const teamById = new Map(store.teams.map((t) => [t.id, t]));
    const votes = Array.from(store.votes.values())
      .sort((a, b) => {
        const ta = teamById.get(a.targetTeamId)?.teamNumber ?? 0;
        const tb = teamById.get(b.targetTeamId)?.teamNumber ?? 0;
        if (ta !== tb) return ta - tb;
        if (a.voterRole !== b.voterRole) {
          return a.voterRole === "admin" ? -1 : 1;
        }
        return a.voterEmail.localeCompare(b.voterEmail);
      })
      .map((v) => ({
        target_team_id: v.targetTeamId,
        target_team_name: teamById.get(v.targetTeamId)?.name ?? v.targetTeamId,
        voter_key: v.voterKey,
        voter_role: v.voterRole,
        voter_team_id: v.voterTeamId,
        voter_team_name: v.voterTeamId
          ? teamById.get(v.voterTeamId)?.name ?? v.voterTeamId
          : null,
        voter_email: v.voterEmail,
        score: v.score,
        updated_at: v.updatedAt,
      }));

    return {
      teams: store.teams.map((t) => ({ ...t })),
      votes,
    };
  },
};
