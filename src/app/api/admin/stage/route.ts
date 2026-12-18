import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  PRESENTATION_DURATION_MS,
  VOTING_DURATION_MS,
} from "@/config/event";
import { requireAdmin } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { isMemoryDbEnabled, memoryStore } from "@/lib/memoryStore";
import { fetchLiveState } from "@/lib/stateBuilder";

export const dynamic = "force-dynamic";

const stageActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("select_team"),
    teamId: z.string().trim().min(1),
  }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("reset_timer") }),
  z.object({
    action: z.literal("start_voting"),
    expectedPhase: z.enum(["presenting", "closed", "idle"]).optional(),
    expectedTeamId: z.string().optional(),
  }),
  z.object({ action: z.literal("force_close") }),
  z.object({
    action: z.literal("close_if_expired"),
    expectedTeamId: z.string().optional(),
  }),
  z.object({ action: z.literal("reopen_voting") }),
  z.object({ action: z.literal("clear_podium") }),
  z.object({
    action: z.literal("toggle_auto_open"),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal("toggle_leaderboard"),
    isPublic: z.boolean(),
  }),
  z.object({ action: z.literal("reset_all") }),
]);

async function markTeamPresented(teamId: string, now: Date): Promise<void> {
  const { teams } = await getCollections();
  await Promise.all([
    teams.updateOne(
      { _id: teamId, presentedAt: null },
      { $set: { hasPresented: true, presentedAt: now } }
    ),
    teams.updateOne({ _id: teamId }, { $set: { hasPresented: true } }),
  ]);
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const body = await req.json().catch(() => null);
    const parsed = stageActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid stage action." },
        { status: 400 }
      );
    }

    const payload = parsed.data;

    if (isMemoryDbEnabled()) {
      const memOutcome = memoryStore.applyStageAction(auth.session, payload);
      if (!memOutcome.ok) {
        return NextResponse.json(
          { error: memOutcome.error },
          { status: memOutcome.status }
        );
      }
      return NextResponse.json({ ok: true, state: memOutcome.state });
    }

    const {
      stageState: stageCol,
      teams: teamsCol,
      votes: votesCol,
      teamVoteProgress: progressCol,
    } = await getCollections();
    const stage = await stageCol.findOne({ _id: 1 });
    if (!stage) {
      return NextResponse.json(
        { error: "stage_state is not initialized." },
        { status: 503 }
      );
    }

    const nowMs = Date.now();
    const now = new Date(nowMs);

    switch (payload.action) {
      case "select_team": {
        const team = await teamsCol.findOne(
          { _id: payload.teamId },
          { projection: { _id: 1 } }
        );
        if (!team) {
          return NextResponse.json(
            { error: "Selected team not found." },
            { status: 404 }
          );
        }

        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              phase: "presenting",
              currentTeamId: payload.teamId,
              timerDurationMs: PRESENTATION_DURATION_MS,
              timerEndsAt: new Date(nowMs + PRESENTATION_DURATION_MS),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "pause": {
        if (stage.phase !== "presenting" && stage.phase !== "voting") {
          return NextResponse.json(
            { error: "Timer can only be paused while presenting or voting." },
            { status: 400 }
          );
        }
        if (stage.isPaused) {
          break;
        }
        const endsAtMs = stage.timerEndsAt
          ? new Date(stage.timerEndsAt).getTime()
          : nowMs;
        const remainingMs = Math.max(0, Math.round(endsAtMs - nowMs));

        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              remainingMsWhenPaused: remainingMs,
              timerEndsAt: null,
              isPaused: true,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "resume": {
        if (stage.phase !== "presenting" && stage.phase !== "voting") {
          return NextResponse.json(
            { error: "No active timer to resume." },
            { status: 400 }
          );
        }
        if (!stage.isPaused) {
          break;
        }
        const remaining = Math.max(0, Number(stage.remainingMsWhenPaused ?? 0));
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              timerEndsAt: new Date(nowMs + remaining),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "reset_timer": {
        if (stage.phase !== "presenting" && stage.phase !== "voting") {
          return NextResponse.json(
            { error: "Start a presentation or voting round before resetting." },
            { status: 400 }
          );
        }
        const duration =
          stage.phase === "presenting"
            ? PRESENTATION_DURATION_MS
            : VOTING_DURATION_MS;
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              timerDurationMs: duration,
              timerEndsAt: new Date(nowMs + duration),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "start_voting": {
        if (!stage.currentTeamId) {
          return NextResponse.json(
            { error: "Select a presenting team before opening voting." },
            { status: 400 }
          );
        }
        if (payload.expectedPhase && stage.phase !== payload.expectedPhase) {
          break;
        }
        if (
          payload.expectedTeamId &&
          stage.currentTeamId !== payload.expectedTeamId
        ) {
          break;
        }

        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              phase: "voting",
              timerDurationMs: VOTING_DURATION_MS,
              timerEndsAt: new Date(nowMs + VOTING_DURATION_MS),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "force_close": {
        if (!stage.currentTeamId) {
          return NextResponse.json(
            { error: "No team is currently on the podium." },
            { status: 400 }
          );
        }
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              phase: "closed",
              timerEndsAt: null,
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        await markTeamPresented(stage.currentTeamId, now);
        break;
      }

      case "close_if_expired": {
        const res = await stageCol.updateOne(
          {
            _id: 1,
            phase: "voting",
            isPaused: false,
            timerEndsAt: { $ne: null, $lte: now },
            ...(payload.expectedTeamId
              ? { currentTeamId: payload.expectedTeamId }
              : {}),
          },
          {
            $set: {
              phase: "closed",
              timerEndsAt: null,
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        if (res.matchedCount > 0 && stage.currentTeamId) {
          await markTeamPresented(stage.currentTeamId, now);
        }
        break;
      }

      case "reopen_voting": {
        if (!stage.currentTeamId) {
          return NextResponse.json(
            { error: "Select a team before reopening voting." },
            { status: 400 }
          );
        }
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              phase: "voting",
              timerDurationMs: VOTING_DURATION_MS,
              timerEndsAt: new Date(nowMs + VOTING_DURATION_MS),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "clear_podium": {
        if (
          stage.currentTeamId &&
          (stage.phase === "voting" || stage.phase === "closed")
        ) {
          await markTeamPresented(stage.currentTeamId, now);
        }
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              phase: "idle",
              currentTeamId: null,
              timerDurationMs: PRESENTATION_DURATION_MS,
              timerEndsAt: null,
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "toggle_auto_open": {
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              autoOpenVoting: payload.enabled,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "toggle_leaderboard": {
        await stageCol.updateOne(
          { _id: 1 },
          {
            $set: {
              leaderboardPublic: payload.isPublic,
              updatedAt: now,
            },
          }
        );
        break;
      }

      case "reset_all": {
        await Promise.all([
          votesCol.deleteMany({}),
          teamsCol.updateMany(
            {},
            { $set: { hasPresented: false, presentedAt: null } }
          ),
          progressCol.updateMany(
            {},
            {
              $set: {
                peerVotesCount: 0,
                adminVotesCount: 0,
                updatedAt: now,
              },
            }
          ),
          stageCol.updateOne(
            { _id: 1 },
            {
              $set: {
                phase: "idle",
                currentTeamId: null,
                timerDurationMs: PRESENTATION_DURATION_MS,
                timerEndsAt: null,
                remainingMsWhenPaused: null,
                isPaused: false,
                autoOpenVoting: true,
                leaderboardPublic: false,
                updatedAt: now,
              },
            }
          ),
        ]);
        break;
      }
    }

    const nextState = await fetchLiveState(auth.session, {
      skipLazyFinalize: true,
    });
    return NextResponse.json({ ok: true, state: nextState });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("POST /api/admin/stage error:", err);
    return NextResponse.json(
      { error: "Failed to update stage state." },
      { status: 500 }
    );
  }
}
