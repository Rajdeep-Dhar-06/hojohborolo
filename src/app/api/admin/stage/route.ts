import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  DEFAULT_MISSED_PEER_SCORE,
  PRESENTATION_DURATION_MS,
  VOTING_DURATION_MS,
} from "@/config/event";
import { requireAdmin } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { buildDefaultPeerVoteTargets } from "@/lib/scoring";
import { fetchLiveState, invalidateEventSnapshot } from "@/lib/stateBuilder";
import type { UserRole } from "@/types/event";

export const dynamic = "force-dynamic";

const stageActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("select_team"),
    teamId: z.string().trim().min(1).max(64),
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
  z.object({ action: z.literal("reopen_voting") }),
  z.object({ action: z.literal("clear_podium") }),
  z.object({
    action: z.literal("toggle_leaderboard"),
    isPublic: z.boolean(),
  }),
  z.object({ action: z.literal("reset_all") }),
]);

function epochFilter(epoch: number) {
  return epoch === 0
    ? { $or: [{ resetEpoch: 0 }, { resetEpoch: { $exists: false } }] }
    : { resetEpoch: epoch };
}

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

/**
 * Marks `targetTeamId` as presented and inserts `DEFAULT_MISSED_PEER_SCORE` (5)
 * for any non-presenting peer team that has not submitted a vote yet.
 * Uses `$setOnInsert` so concurrent real votes are never overwritten, and checks
 * `expectedEpoch` to avoid resurrecting data after a concurrent `reset_all`.
 */
async function finalizePeerVotingForTeam(
  targetTeamId: string,
  now: Date,
  expectedEpoch: number
): Promise<void> {
  const {
    stageState: stageCol,
    teams: teamsCol,
    accounts: accountsCol,
    votes: votesCol,
    teamVoteProgress: progressCol,
  } = await getCollections();

  await markTeamPresented(targetTeamId, now);

  const [teamDocs, teamAccountDocs, existingPeerVotes] = await Promise.all([
    teamsCol.find({}, { projection: { _id: 1 } }).toArray(),
    accountsCol
      .find(
        { role: "team" },
        { projection: { email: 1, teamId: 1 } }
      )
      .toArray(),
    votesCol
      .find(
        { targetTeamId, voterRole: "team", ...epochFilter(expectedEpoch) },
        { projection: { voterTeamId: 1 } }
      )
      .toArray(),
  ]);

  const votedTeamIds = new Set<string>();
  for (const v of existingPeerVotes) {
    if (v.voterTeamId) votedTeamIds.add(v.voterTeamId);
  }

  const missingTeamIds = buildDefaultPeerVoteTargets(
    teamDocs.map((t) => t._id),
    targetTeamId,
    votedTeamIds
  );

  if (missingTeamIds.length > 0) {
    const emailByTeamId = new Map<string, string>();
    for (const acc of teamAccountDocs) {
      if (acc.teamId) {
        emailByTeamId.set(acc.teamId, acc.email);
      }
    }

    await votesCol.bulkWrite(
      missingTeamIds.map((voterTeamId) => {
        const voterKey = `team:${voterTeamId}`;
        return {
          updateOne: {
            filter: { targetTeamId, voterKey },
            update: {
              $setOnInsert: {
                targetTeamId,
                voterKey,
                voterRole: "team" as const,
                voterTeamId,
                voterEmail:
                  emailByTeamId.get(voterTeamId) ?? `${voterTeamId}@unknown`,
                score: DEFAULT_MISSED_PEER_SCORE,
                isDefault: true,
                resetEpoch: expectedEpoch,
                createdAt: now,
                updatedAt: now,
              },
            },
            upsert: true,
          },
        };
      }),
      { ordered: false }
    );
  }

  const [latestStage, roleCounts] = await Promise.all([
    stageCol.findOne({ _id: 1 }, { projection: { resetEpoch: 1 } }),
    votesCol
      .aggregate<{ _id: UserRole; count: number }>([
        { $match: { targetTeamId, ...epochFilter(expectedEpoch) } },
        { $group: { _id: "$voterRole", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const currentEpoch = Number(latestStage?.resetEpoch ?? 0);
  if (currentEpoch !== expectedEpoch) {
    await votesCol.deleteMany({
      $or: [
        { resetEpoch: { $lt: currentEpoch } },
        { resetEpoch: { $exists: false } },
      ],
    });
    return;
  }

  let peerVotesCount = 0;
  let adminVotesCount = 0;
  for (const row of roleCounts) {
    if (row._id === "team") peerVotesCount = row.count;
    if (row._id === "admin") adminVotesCount = row.count;
  }

  await progressCol.updateOne(
    { _id: targetTeamId },
    {
      $set: {
        teamId: targetTeamId,
        peerVotesCount,
        adminVotesCount,
        updatedAt: now,
      },
    },
    { upsert: true }
  );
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

    const {
      stageState: stageCol,
      teams: teamsCol,
      votes: votesCol,
      teamVoteProgress: progressCol,
      voteArchives: voteArchivesCol,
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
    const currentEpoch = Number(stage.resetEpoch ?? 0);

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

        const prevBefore = await stageCol.findOneAndUpdate(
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
          },
          { returnDocument: "before" }
        );

        const prevTeamId = prevBefore?.currentTeamId ?? null;
        const prevPhase = prevBefore?.phase ?? stage.phase;
        const prevEpoch = Number(prevBefore?.resetEpoch ?? currentEpoch);

        // If admin replaces a team directly while voting was still open, apply default 5s
        if (
          prevTeamId &&
          prevTeamId !== payload.teamId &&
          prevPhase === "voting"
        ) {
          await finalizePeerVotingForTeam(prevTeamId, now, prevEpoch);
        }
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

        await stageCol.findOneAndUpdate(
          { _id: 1, phase: { $in: ["presenting", "voting"] }, isPaused: false },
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
        await stageCol.findOneAndUpdate(
          { _id: 1, phase: { $in: ["presenting", "voting"] }, isPaused: true },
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
        await stageCol.findOneAndUpdate(
          { _id: 1, phase: stage.phase },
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
        if (
          payload.expectedTeamId &&
          stage.currentTeamId !== payload.expectedTeamId
        ) {
          return NextResponse.json(
            { error: "Active stage team changed. Refreshing state." },
            { status: 409 }
          );
        }
        if (stage.phase === "voting") {
          return NextResponse.json(
            { error: "Voting is already open for this team." },
            { status: 409 }
          );
        }
        if (stage.phase !== "presenting") {
          return NextResponse.json(
            {
              error:
                "Voting can only be opened during an active presentation. Use Reopen if voting already closed.",
            },
            { status: 400 }
          );
        }

        const updated = await stageCol.findOneAndUpdate(
          { _id: 1, phase: "presenting", currentTeamId: stage.currentTeamId },
          {
            $set: {
              phase: "voting",
              timerDurationMs: VOTING_DURATION_MS,
              timerEndsAt: new Date(nowMs + VOTING_DURATION_MS),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          },
          { returnDocument: "after" }
        );

        if (!updated) {
          return NextResponse.json(
            { error: "Stage state was updated by another administrator." },
            { status: 409 }
          );
        }
        break;
      }

      case "force_close": {
        if (!stage.currentTeamId || stage.phase !== "voting") {
          return NextResponse.json(
            { error: "Voting is not currently open." },
            { status: 400 }
          );
        }
        const closedBefore = await stageCol.findOneAndUpdate(
          { _id: 1, phase: "voting", currentTeamId: stage.currentTeamId },
          {
            $set: {
              phase: "closed",
              timerEndsAt: null,
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          },
          { returnDocument: "before" }
        );
        if (closedBefore && closedBefore.currentTeamId) {
          await finalizePeerVotingForTeam(
            closedBefore.currentTeamId,
            now,
            Number(closedBefore.resetEpoch ?? currentEpoch)
          );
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
        if (stage.phase !== "closed") {
          return NextResponse.json(
            {
              error:
                "Voting can only be reopened after the voting window has closed.",
            },
            { status: 400 }
          );
        }
        const reopened = await stageCol.findOneAndUpdate(
          { _id: 1, phase: "closed", currentTeamId: stage.currentTeamId },
          {
            $set: {
              phase: "voting",
              timerDurationMs: VOTING_DURATION_MS,
              timerEndsAt: new Date(nowMs + VOTING_DURATION_MS),
              remainingMsWhenPaused: null,
              isPaused: false,
              updatedAt: now,
            },
          },
          { returnDocument: "after" }
        );
        if (!reopened) {
          return NextResponse.json(
            { error: "Stage state was updated by another administrator." },
            { status: 409 }
          );
        }
        break;
      }

      case "clear_podium": {
        const clearedBefore = await stageCol.findOneAndUpdate(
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
          },
          { returnDocument: "before" }
        );

        const prevTeamId = clearedBefore?.currentTeamId ?? null;
        const prevPhase = clearedBefore?.phase ?? stage.phase;
        const prevEpoch = Number(clearedBefore?.resetEpoch ?? currentEpoch);

        if (prevTeamId && prevPhase === "voting") {
          await finalizePeerVotingForTeam(prevTeamId, now, prevEpoch);
        } else if (prevTeamId && prevPhase === "closed") {
          await markTeamPresented(prevTeamId, now);
        }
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
        // Step A: Atomically increment resetEpoch and reset stage_state FIRST so
        // in-flight POST /api/votes detect the epoch change and abort/scrub cleanly.
        const updatedStage = await stageCol.findOneAndUpdate(
          { _id: 1 },
          {
            $inc: { resetEpoch: 1 },
            $set: {
              phase: "idle",
              currentTeamId: null,
              timerDurationMs: PRESENTATION_DURATION_MS,
              timerEndsAt: null,
              remainingMsWhenPaused: null,
              isPaused: false,
              leaderboardPublic: false,
              updatedAt: now,
            },
            $unset: {
              autoOpenVoting: "",
            },
          },
          { returnDocument: "after" }
        );

        const newEpoch = Number(updatedStage?.resetEpoch ?? currentEpoch + 1);
        const preResetFilter = {
          $or: [
            { resetEpoch: { $lt: newEpoch } },
            { resetEpoch: { $exists: false } },
          ],
        };

        // Step B: Archive a full recovery snapshot before deleting votes
        const [preResetVotes, preResetTeams] = await Promise.all([
          votesCol.find(preResetFilter).toArray(),
          teamsCol.find({}).sort({ teamNumber: 1 }).toArray(),
        ]);

        if (preResetVotes.length > 0) {
          await voteArchivesCol.insertOne({
            archivedAt: now,
            archivedBy: auth.session.email,
            resetEpochBefore: currentEpoch,
            voteCount: preResetVotes.length,
            teams: preResetTeams,
            votes: preResetVotes,
          });
        }

        // Step C: Purge all votes strictly prior to newEpoch and reset teams/progress
        await Promise.all([
          votesCol.deleteMany(preResetFilter),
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
        ]);
        break;
      }
    }

    invalidateEventSnapshot();
    const nextState = await fetchLiveState(auth.session, { forceFresh: true });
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
