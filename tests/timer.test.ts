import { describe, expect, it } from "vitest";
import {
  computeRemainingMs,
  getEffectivePhase,
  isVotingWindowOpen,
} from "@/lib/scoring";

describe("timer & voting window helpers", () => {
  const baseNow = Date.parse("2026-12-19T10:00:00.000Z");

  it("computes remaining ms when presenting or voting is active and clamps at 0", () => {
    const stage = {
      phase: "voting" as const,
      isPaused: false,
      remainingMsWhenPaused: null,
      timerEndsAt: new Date(baseNow + 30_000).toISOString(),
    };
    expect(computeRemainingMs(stage, baseNow)).toBe(30_000);
    expect(computeRemainingMs(stage, baseNow + 35_000)).toBe(0);
  });

  it("preserves frozen remaining ms when paused and blocks voting while paused", () => {
    const stage = {
      phase: "voting" as const,
      isPaused: true,
      remainingMsWhenPaused: 22_400,
      timerEndsAt: null,
      currentTeamId: "team-01",
    };
    expect(computeRemainingMs(stage, baseNow + 60_000)).toBe(22_400);
    expect(isVotingWindowOpen(stage)).toBe(false);
  });

  it("keeps phase at presenting/voting even when timer reaches 00:00 until admin transitions", () => {
    expect(getEffectivePhase({ phase: "presenting" })).toBe("presenting");
    expect(getEffectivePhase({ phase: "voting" })).toBe("voting");
    expect(getEffectivePhase({ phase: "closed" })).toBe("closed");
  });

  it("keeps voting open past 00:00 until explicitly closed or paused", () => {
    const openStage = {
      phase: "voting" as const,
      isPaused: false,
      currentTeamId: "team-03",
    };

    expect(isVotingWindowOpen(openStage)).toBe(true);

    expect(
      isVotingWindowOpen({
        ...openStage,
        isPaused: true,
      })
    ).toBe(false);

    expect(
      isVotingWindowOpen({
        ...openStage,
        phase: "closed",
      })
    ).toBe(false);

    expect(
      isVotingWindowOpen({
        ...openStage,
        phase: "presenting",
      })
    ).toBe(false);
  });
});
