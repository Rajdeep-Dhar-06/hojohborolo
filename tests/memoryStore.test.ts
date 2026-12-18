import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_ROSTER, TEAM_ROSTER } from "@/config/roster";
import { memoryStore } from "@/lib/memoryStore";
import type { UserSession } from "@/types/event";

const adminSession: UserSession = {
  email: "rajdeepdhar.dev@gmail.com",
  role: "admin",
  displayName: "Rajdeep Dhar",
  teamId: null,
};

const team1Session: UserSession = {
  email: "banerjeerithisha@gmail.com",
  role: "team",
  displayName: "Rithisha Banerjee",
  teamId: "team-01",
};

const team2Session: UserSession = {
  email: "2025arghyadeep@gmail.com",
  role: "team",
  displayName: "Arghyadeep Bag",
  teamId: "team-02",
};

describe("memoryStore end-to-end event flow", () => {
  beforeEach(() => {
    memoryStore.resetForTest();
  });

  it("loads all 20 unique team accounts and 2 admin accounts with expected access codes", () => {
    expect(ADMIN_ROSTER).toHaveLength(2);
    expect(TEAM_ROSTER).toHaveLength(20);

    const seenEmails = new Set<string>();
    for (const admin of ADMIN_ROSTER) {
      const found = memoryStore.findAccount(admin.email);
      expect(found).not.toBeNull();
      expect(found?.role).toBe("admin");
      expect(found?.access_code).toBe("admin");
      seenEmails.add(admin.email.toLowerCase());
    }

    for (const team of TEAM_ROSTER) {
      const found = memoryStore.findAccount(team.leaderEmail);
      expect(found).not.toBeNull();
      expect(found?.role).toBe("team");
      expect(found?.team_id).toBe(team.id);
      expect(found?.access_code).toBe(team.accessCode);
      expect(found?.access_code).toBe(
        team.name.toLowerCase().replaceAll(/\s+/g, "")
      );
      seenEmails.add(team.leaderEmail.toLowerCase());
    }

    expect(seenEmails.size).toBe(22);
  });

  it("executes select_team -> start_voting -> votes -> force_close -> leaderboard reveal", () => {
    // 1. Admin selects Team 1 for podium (3:00 presenting)
    const selectRes = memoryStore.applyStageAction(adminSession, {
      action: "select_team",
      teamId: "team-01",
    });
    expect(selectRes.ok).toBe(true);
    if (selectRes.ok) {
      expect(selectRes.state.stageState.phase).toBe("presenting");
      expect(selectRes.state.stageState.currentTeamId).toBe("team-01");
    }

    // Votes rejected during presenting phase
    const earlyVote = memoryStore.submitVote(team2Session, "team-01", 8);
    expect(earlyVote.ok).toBe(false);

    // 2. Admin starts voting early (45s window)
    const voteOpenRes = memoryStore.applyStageAction(adminSession, {
      action: "start_voting",
    });
    expect(voteOpenRes.ok).toBe(true);
    if (voteOpenRes.ok) {
      expect(voteOpenRes.state.stageState.phase).toBe("voting");
    }

    // Self-vote is blocked for Team 1
    const selfVote = memoryStore.submitVote(team1Session, "team-01", 10);
    expect(selfVote.ok).toBe(false);
    if (!selfVote.ok) expect(selfVote.status).toBe(403);

    // Team 2 votes 9/10 and Admin 1 votes 26/30
    expect(memoryStore.submitVote(team2Session, "team-01", 9).ok).toBe(true);
    expect(memoryStore.submitVote(adminSession, "team-01", 26).ok).toBe(true);

    // Live vote progress updates
    const state = memoryStore.getLiveState(team2Session);
    expect(state.progressByTeam["team-01"]?.peerVotesCount).toBe(1);
    expect(state.progressByTeam["team-01"]?.adminVotesCount).toBe(1);
    expect(state.myVote?.score).toBe(9);

    // 3. Force close voting locks further votes
    const closeRes = memoryStore.applyStageAction(adminSession, {
      action: "force_close",
    });
    expect(closeRes.ok).toBe(true);
    const lateVote = memoryStore.submitVote(team2Session, "team-01", 10);
    expect(lateVote.ok).toBe(false);

    // 4. Leaderboard is hidden from teams until published, but visible to admin
    const teamBoardHidden = memoryStore.getLeaderboard(team2Session);
    expect(teamBoardHidden.public).toBe(false);
    expect(teamBoardHidden.entries).toEqual([]);

    const adminBoard = memoryStore.getLeaderboard(adminSession);
    expect(adminBoard.entries[0]?.teamId).toBe("team-01");
    expect(adminBoard.entries[0]?.ocScore).toBe(26);
    expect(adminBoard.entries[0]?.peerScore).toBe(9);
    expect(adminBoard.entries[0]?.totalScore).toBe(35);

    // 5. Publish leaderboard -> team now sees standings
    memoryStore.applyStageAction(adminSession, {
      action: "toggle_leaderboard",
      isPublic: true,
    });
    const teamBoardPublic = memoryStore.getLeaderboard(team2Session);
    expect(teamBoardPublic.public).toBe(true);
    expect(teamBoardPublic.entries[0]?.totalScore).toBe(35);
  });

  it("lazily finalizes an expired voting round server-side in getLiveState", () => {
    vi.useFakeTimers();
    const base = new Date("2026-12-19T10:00:00.000Z");
    vi.setSystemTime(base);

    try {
      memoryStore.resetForTest();
      memoryStore.applyStageAction(adminSession, {
        action: "select_team",
        teamId: "team-03",
      });
      memoryStore.applyStageAction(adminSession, {
        action: "start_voting",
      });

      const before = memoryStore.getLiveState(adminSession);
      expect(before.stageState.phase).toBe("voting");

      // Advance 45s + 2.5s (past 2s grace window)
      vi.setSystemTime(new Date(base.getTime() + 47_500));

      const after = memoryStore.getLiveState(adminSession);
      expect(after.stageState.phase).toBe("closed");
      expect(after.effectivePhase).toBe("closed");
      const team3 = after.teams.find((t) => t.id === "team-03");
      expect(team3?.hasPresented).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets all scores, presentation statuses, and stage state while keeping accounts", () => {
    memoryStore.applyStageAction(adminSession, {
      action: "select_team",
      teamId: "team-01",
    });
    memoryStore.applyStageAction(adminSession, { action: "start_voting" });
    expect(memoryStore.submitVote(team2Session, "team-01", 9).ok).toBe(true);
    expect(memoryStore.submitVote(adminSession, "team-01", 28).ok).toBe(true);
    memoryStore.applyStageAction(adminSession, { action: "force_close" });
    memoryStore.applyStageAction(adminSession, {
      action: "toggle_leaderboard",
      isPublic: true,
    });

    const resetRes = memoryStore.applyStageAction(adminSession, {
      action: "reset_all",
    });
    expect(resetRes.ok).toBe(true);
    if (resetRes.ok) {
      expect(resetRes.state.stageState.phase).toBe("idle");
      expect(resetRes.state.stageState.currentTeamId).toBeNull();
      expect(resetRes.state.stageState.leaderboardPublic).toBe(false);
      expect(resetRes.state.teams).toHaveLength(20);
      expect(resetRes.state.teams.every((t) => !t.hasPresented && t.presentedAt === null)).toBe(true);
      expect(resetRes.state.progressByTeam["team-01"]?.peerVotesCount).toBe(0);
      expect(resetRes.state.progressByTeam["team-01"]?.adminVotesCount).toBe(0);
    }

    const board = memoryStore.getLeaderboard(adminSession);
    expect(board.entries.every((e) => e.totalScore === 0)).toBe(true);
    expect(memoryStore.findAccount(adminSession.email)).not.toBeNull();
    expect(memoryStore.findAccount(team1Session.email)).not.toBeNull();
  });

  it("allows admins to score or edit any team at any time while keeping team voting restricted", () => {
    // Stage is idle (no team on stage): admin can score team-01, team cannot
    expect(memoryStore.submitVote(team2Session, "team-01", 8).ok).toBe(false);
    expect(memoryStore.submitVote(adminSession, "team-01", 22).ok).toBe(true);

    // Team 2 goes on stage (presenting): admin can still edit team-01's score
    memoryStore.applyStageAction(adminSession, {
      action: "select_team",
      teamId: "team-02",
    });
    expect(memoryStore.submitVote(team1Session, "team-02", 8).ok).toBe(false);
    expect(memoryStore.submitVote(adminSession, "team-01", 27).ok).toBe(true);

    // Voting opens then closes for Team 2: admin can still update Team 2's score after close
    memoryStore.applyStageAction(adminSession, { action: "start_voting" });
    memoryStore.applyStageAction(adminSession, { action: "force_close" });
    expect(memoryStore.submitVote(team1Session, "team-02", 9).ok).toBe(false);
    expect(memoryStore.submitVote(adminSession, "team-02", 29).ok).toBe(true);

    const board = memoryStore.getLeaderboard(adminSession);
    const team1Row = board.entries.find((e) => e.teamId === "team-01");
    const team2Row = board.entries.find((e) => e.teamId === "team-02");
    expect(team1Row?.ocScore).toBe(27);
    expect(team2Row?.ocScore).toBe(29);
  });
});
