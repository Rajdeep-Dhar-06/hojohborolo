import { describe, expect, it } from "vitest";
import { DEFAULT_MISSED_PEER_SCORE } from "@/config/event";
import {
  aggregateLeaderboard,
  buildDefaultPeerVoteTargets,
  validateVoteSubmission,
  type VoteRecord,
} from "@/lib/scoring";
import type { TeamDTO } from "@/types/event";

function makeTeams(count: number): TeamDTO[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    return {
      id: `team-${String(n).padStart(2, "0")}`,
      teamNumber: n,
      name: `Team ${n}`,
      projectTitle: `Project ${n}`,
      hasPresented: true,
      presentedAt: "2026-12-19T10:00:00.000Z",
    };
  });
}

describe("validateVoteSubmission", () => {
  it("accepts integer team scores between 0 and 10 for non-self targets", () => {
    expect(
      validateVoteSubmission({
        role: "team",
        voterTeamId: "team-02",
        targetTeamId: "team-01",
        score: 0,
      })
    ).toEqual({ ok: true, score: 0 });

    expect(
      validateVoteSubmission({
        role: "team",
        voterTeamId: "team-02",
        targetTeamId: "team-01",
        score: 10,
      })
    ).toEqual({ ok: true, score: 10 });
  });

  it("rejects self-voting for teams", () => {
    const res = validateVoteSubmission({
      role: "team",
      voterTeamId: "team-05",
      targetTeamId: "team-05",
      score: 10,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(403);
  });

  it("rejects out-of-range or decimal scores", () => {
    expect(
      validateVoteSubmission({
        role: "team",
        voterTeamId: "team-02",
        targetTeamId: "team-01",
        score: 11,
      }).ok
    ).toBe(false);

    expect(
      validateVoteSubmission({
        role: "team",
        voterTeamId: "team-02",
        targetTeamId: "team-01",
        score: -1,
      }).ok
    ).toBe(false);

    expect(
      validateVoteSubmission({
        role: "team",
        voterTeamId: "team-02",
        targetTeamId: "team-01",
        score: 8.5,
      }).ok
    ).toBe(false);
  });

  it("accepts integer admin scores between 0 and 30 and rejects 31", () => {
    expect(
      validateVoteSubmission({
        role: "admin",
        voterTeamId: null,
        targetTeamId: "team-01",
        score: 30,
      })
    ).toEqual({ ok: true, score: 30 });

    expect(
      validateVoteSubmission({
        role: "admin",
        voterTeamId: null,
        targetTeamId: "team-01",
        score: 31,
      }).ok
    ).toBe(false);
  });
});

describe("aggregateLeaderboard", () => {
  it("calculates exact 250-point maximum (2 admins x 30 + 19 peers x 10)", () => {
    const teams = makeTeams(20);
    const votes: VoteRecord[] = [
      {
        targetTeamId: "team-01",
        voterKey: "admin:a1",
        voterRole: "admin",
        voterTeamId: null,
        score: 30,
      },
      {
        targetTeamId: "team-01",
        voterKey: "admin:a2",
        voterRole: "admin",
        voterTeamId: null,
        score: 30,
      },
    ];

    // Remaining 19 teams all give 10, plus a hypothetical bad self-vote that must be ignored
    for (let i = 1; i <= 20; i++) {
      const voterId = `team-${String(i).padStart(2, "0")}`;
      votes.push({
        targetTeamId: "team-01",
        voterKey: `team:${voterId}`,
        voterRole: "team",
        voterTeamId: voterId,
        score: 10,
      });
    }

    const board = aggregateLeaderboard(teams, votes);
    const first = board[0];
    expect(first.teamId).toBe("team-01");
    expect(first.rank).toBe(1);
    expect(first.ocScore).toBe(60);
    expect(first.peerScore).toBe(190);
    expect(first.totalScore).toBe(250);
    expect(first.adminVotesCount).toBe(2);
    expect(first.peerVotesCount).toBe(19);
  });

  it("breaks ties by higher OC score by default, shares ranks on exact ties, and supports custom tie-breakers", () => {
    const teams = makeTeams(5);
    const votes: VoteRecord[] = [
      {
        targetTeamId: "team-01",
        voterKey: "admin:a1",
        voterRole: "admin",
        voterTeamId: null,
        score: 25,
      },
      {
        targetTeamId: "team-02",
        voterKey: "admin:a1",
        voterRole: "admin",
        voterTeamId: null,
        score: 10,
      },
      {
        targetTeamId: "team-02",
        voterKey: "team:team-01",
        voterRole: "team",
        voterTeamId: "team-01",
        score: 10,
      },
      {
        targetTeamId: "team-03",
        voterKey: "admin:a1",
        voterRole: "admin",
        voterTeamId: null,
        score: 20,
      },
      {
        targetTeamId: "team-04",
        voterKey: "admin:a1",
        voterRole: "admin",
        voterTeamId: null,
        score: 5,
      },
      {
        targetTeamId: "team-05",
        voterKey: "admin:a1",
        voterRole: "admin",
        voterTeamId: null,
        score: 5,
      },
    ];

    const defaultBoard = aggregateLeaderboard(teams, votes);
    expect(defaultBoard.map((r) => [r.teamId, r.totalScore, r.rank])).toEqual([
      ["team-01", 25, 1],
      ["team-03", 20, 2], // OC 20 beats OC 10
      ["team-02", 20, 3],
      ["team-04", 5, 4], // Exact tie (total=5, oc=5)
      ["team-05", 5, 4],
    ]);

    // Custom tie-breaker: higher peerScore wins ties
    const peerTieBroken = aggregateLeaderboard(
      teams,
      votes,
      (a, b) => b.peerScore - a.peerScore
    );
    expect(peerTieBroken.map((r) => [r.teamId, r.rank])).toEqual([
      ["team-01", 1],
      ["team-02", 2],
      ["team-03", 3],
      ["team-04", 4],
      ["team-05", 4],
    ]);
  });
});

describe("buildDefaultPeerVoteTargets & default missed score (5)", () => {
  it("excludes presenting team and already-voted teams, assigning 5 to remaining peers", () => {
    const teams = makeTeams(20);
    const allIds = teams.map((t) => t.id);

    // Presenting team-01; teams 02 and 03 voted (8 and 10)
    const votedSet = new Set(["team-02", "team-03"]);
    const missing = buildDefaultPeerVoteTargets(allIds, "team-01", votedSet);

    expect(missing).toHaveLength(17);
    expect(missing).not.toContain("team-01");
    expect(missing).not.toContain("team-02");
    expect(missing).not.toContain("team-03");

    const votes: VoteRecord[] = [
      {
        targetTeamId: "team-01",
        voterKey: "team:team-02",
        voterRole: "team",
        voterTeamId: "team-02",
        score: 8,
      },
      {
        targetTeamId: "team-01",
        voterKey: "team:team-03",
        voterRole: "team",
        voterTeamId: "team-03",
        score: 10,
      },
      ...missing.map((tid) => ({
        targetTeamId: "team-01",
        voterKey: `team:${tid}`,
        voterRole: "team" as const,
        voterTeamId: tid,
        score: DEFAULT_MISSED_PEER_SCORE,
      })),
    ];

    const board = aggregateLeaderboard(teams, votes);
    const target = board.find((b) => b.teamId === "team-01");
    expect(target?.peerVotesCount).toBe(19);
    expect(target?.peerScore).toBe(8 + 10 + 17 * 5); // 103
  });
});
