import {
  MAX_ADMIN_SCORE,
  MAX_PEER_SCORE,
  MIN_SCORE,
} from "@/config/event";
import type {
  LeaderboardEntry,
  StagePhase,
  StageStateDTO,
  TeamDTO,
  UserRole,
} from "@/types/event";

export interface VoteRecord {
  targetTeamId: string;
  voterKey: string;
  voterRole: UserRole;
  voterTeamId: string | null;
  score: number;
}

export type TieBreakerComparator = (
  a: Omit<LeaderboardEntry, "rank">,
  b: Omit<LeaderboardEntry, "rank">
) => number;

/**
 * Computes milliseconds remaining on the stage timer relative to `nowMs`.
 */
export function computeRemainingMs(
  stage: Pick<
    StageStateDTO,
    "phase" | "isPaused" | "remainingMsWhenPaused" | "timerEndsAt"
  >,
  nowMs: number
): number {
  if (stage.phase === "idle" || stage.phase === "closed") {
    return 0;
  }
  if (stage.isPaused) {
    return Math.max(0, stage.remainingMsWhenPaused ?? 0);
  }
  if (!stage.timerEndsAt) {
    return 0;
  }
  const endsAtMs = Date.parse(stage.timerEndsAt);
  if (Number.isNaN(endsAtMs)) {
    return 0;
  }
  return Math.max(0, endsAtMs - nowMs);
}

/**
 * Derives the effective logical phase.
 * Timers are strictly manual-gated by admins: reaching 00:00 holds in the
 * current phase until an admin explicitly opens or closes voting.
 */
export function getEffectivePhase(
  stage: Pick<StageStateDTO, "phase">
): StagePhase {
  return stage.phase;
}

/**
 * Server-authoritative check for accepting a vote submission.
 * Voting remains open (even at 00:00) while `phase === "voting"` and not paused,
 * until an admin explicitly closes the voting window.
 */
export function isVotingWindowOpen(
  stage: Pick<StageStateDTO, "phase" | "isPaused" | "currentTeamId">
): boolean {
  if (stage.phase !== "voting") return false;
  if (stage.isPaused) return false;
  if (!stage.currentTeamId) return false;
  return true;
}

/**
 * Returns the IDs of all non-presenting peer teams that have not yet submitted
 * a vote for `targetTeamId`, so they can receive the default missed-vote score.
 */
export function buildDefaultPeerVoteTargets(
  teamIds: readonly string[],
  targetTeamId: string,
  votedTeamIds: ReadonlySet<string>
): string[] {
  return teamIds.filter(
    (teamId) => teamId !== targetTeamId && !votedTeamIds.has(teamId)
  );
}

export function validateVoteSubmission(params: {
  role: UserRole;
  voterTeamId: string | null;
  targetTeamId: string;
  score: unknown;
}): { ok: true; score: number } | { ok: false; error: string; status: number } {
  const { role, voterTeamId, targetTeamId, score } = params;

  if (typeof score !== "number" || !Number.isInteger(score)) {
    return {
      ok: false,
      error: "Score must be a whole integer.",
      status: 400,
    };
  }

  if (role === "team") {
    if (!voterTeamId) {
      return {
        ok: false,
        error: "Team account is missing a team assignment.",
        status: 403,
      };
    }
    if (voterTeamId === targetTeamId) {
      return {
        ok: false,
        error: "Self-voting is not allowed while your team is on the podium.",
        status: 403,
      };
    }
    if (score < MIN_SCORE || score > MAX_PEER_SCORE) {
      return {
        ok: false,
        error: `Team score must be an integer between ${MIN_SCORE} and ${MAX_PEER_SCORE}.`,
        status: 400,
      };
    }
    return { ok: true, score };
  }

  if (score < MIN_SCORE || score > MAX_ADMIN_SCORE) {
    return {
      ok: false,
      error: `Admin score must be an integer between ${MIN_SCORE} and ${MAX_ADMIN_SCORE}.`,
      status: 400,
    };
  }
  return { ok: true, score };
}

/**
 * Default tie-breaker: higher OC Judge score wins exact totalScore ties.
 */
const DEFAULT_TIE_BREAKER: TieBreakerComparator = (a, b) =>
  b.ocScore - a.ocScore;

/**
 * Aggregates raw votes into 250-point standings (60 OC + 190 Peer).
 * Breaks equal totalScore ties using `tieBreaker` (defaults to higher OC Judge
 * score) and assigns standard competition ranks (1, 2, 2, 4) for remaining ties.
 */
export function aggregateLeaderboard(
  teams: TeamDTO[],
  votes: VoteRecord[],
  tieBreaker: TieBreakerComparator = DEFAULT_TIE_BREAKER
): LeaderboardEntry[] {
  const acc = new Map<
    string,
    {
      ocScore: number;
      peerScore: number;
      adminVotesCount: number;
      peerVotesCount: number;
    }
  >();

  for (const team of teams) {
    acc.set(team.id, {
      ocScore: 0,
      peerScore: 0,
      adminVotesCount: 0,
      peerVotesCount: 0,
    });
  }

  for (const vote of votes) {
    const bucket = acc.get(vote.targetTeamId);
    if (!bucket) continue;

    if (vote.voterRole === "admin") {
      bucket.ocScore += vote.score;
      bucket.adminVotesCount += 1;
    } else if (vote.voterTeamId !== vote.targetTeamId) {
      bucket.peerScore += vote.score;
      bucket.peerVotesCount += 1;
    }
  }

  const rows: Omit<LeaderboardEntry, "rank">[] = teams.map((team) => {
    const totals = acc.get(team.id) ?? {
      ocScore: 0,
      peerScore: 0,
      adminVotesCount: 0,
      peerVotesCount: 0,
    };
    return {
      teamId: team.id,
      teamNumber: team.teamNumber,
      teamName: team.name,
      projectTitle: team.projectTitle,
      hasPresented: team.hasPresented,
      ocScore: totals.ocScore,
      peerScore: totals.peerScore,
      totalScore: totals.ocScore + totals.peerScore,
      adminVotesCount: totals.adminVotesCount,
      peerVotesCount: totals.peerVotesCount,
    };
  });

  rows.sort((a, b) => {
    if (b.totalScore !== a.totalScore) {
      return b.totalScore - a.totalScore;
    }
    if (tieBreaker) {
      const custom = tieBreaker(a, b);
      if (custom !== 0) return custom;
    }
    return a.teamNumber - b.teamNumber;
  });

  // Standard competition ranking (1, 2, 2, 4) for entries equal after tieBreaker
  const ranked: LeaderboardEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const current = rows[i];
    let rank = i + 1;
    if (i > 0) {
      const prev = rows[i - 1];
      const isTied =
        current.totalScore === prev.totalScore &&
        tieBreaker(current, prev) === 0;
      if (isTied) {
        rank = ranked[i - 1].rank;
      }
    }
    ranked.push({ ...current, rank });
  }

  return ranked;
}
