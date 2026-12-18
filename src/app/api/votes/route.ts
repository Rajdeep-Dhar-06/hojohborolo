import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { isVotingWindowOpen, validateVoteSubmission } from "@/lib/scoring";
import {
  buildVoterKey,
  invalidateEventSnapshot,
  mapStageDoc,
} from "@/lib/stateBuilder";
import type { UserRole } from "@/types/event";

export const dynamic = "force-dynamic";

const voteSchema = z.object({
  targetTeamId: z.string().trim().min(1).max(64),
  score: z.number().int(),
});

function epochFilter(epoch: number) {
  return epoch === 0
    ? { $or: [{ resetEpoch: 0 }, { resetEpoch: { $exists: false } }] }
    : { resetEpoch: epoch };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSession();
    if (!auth.ok) return auth.response;
    const { session } = auth;

    const body = await req.json().catch(() => null);
    const parsed = voteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid vote payload. Score must be a whole integer." },
        { status: 400 }
      );
    }

    const { targetTeamId, score } = parsed.data;

    const validation = validateVoteSubmission({
      role: session.role,
      voterTeamId: session.teamId,
      targetTeamId,
      score,
    });
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: validation.status }
      );
    }

    const {
      stageState: stageCol,
      teams: teamsCol,
      votes: votesCol,
      teamVoteProgress: progressCol,
    } = await getCollections();

    // Round-trip 1: Load stage_state (epoch + voting gate) and target team
    const [stageDoc, targetTeam] = await Promise.all([
      stageCol.findOne({ _id: 1 }),
      teamsCol.findOne({ _id: targetTeamId }, { projection: { _id: 1 } }),
    ]);

    if (!targetTeam) {
      return NextResponse.json(
        { error: "Target team not found." },
        { status: 404 }
      );
    }

    if (!stageDoc) {
      return NextResponse.json(
        { error: "Stage state is not initialized." },
        { status: 503 }
      );
    }

    const voteEpoch = Number(stageDoc.resetEpoch ?? 0);
    const stage = mapStageDoc(stageDoc);

    if (session.role === "team") {
      if (stage.currentTeamId !== targetTeamId) {
        return NextResponse.json(
          { error: "This team is no longer on the active voting podium." },
          { status: 409 }
        );
      }

      if (!isVotingWindowOpen(stage)) {
        const reason = stage.isPaused
          ? "Voting is currently paused by an administrator."
          : "Voting lines are closed.";
        return NextResponse.json({ error: reason }, { status: 403 });
      }
    }

    const now = new Date();
    const voterKey = buildVoterKey(session);

    // Round-trip 2: Persist vote tagged with the observed resetEpoch
    await votesCol.updateOne(
      { targetTeamId, voterKey },
      {
        $set: {
          voterRole: session.role,
          voterTeamId: session.role === "team" ? session.teamId : null,
          voterEmail: session.email,
          score: validation.score,
          isDefault: false,
          resetEpoch: voteEpoch,
          updatedAt: now,
        },
        $setOnInsert: {
          targetTeamId,
          voterKey,
          createdAt: now,
        },
      },
      { upsert: true }
    );

    // Round-trip 3: Re-verify resetEpoch fence & count active votes in one aggregation
    const [latestStage, roleCounts] = await Promise.all([
      stageCol.findOne({ _id: 1 }, { projection: { resetEpoch: 1 } }),
      votesCol
        .aggregate<{ _id: UserRole; count: number }>([
          { $match: { targetTeamId, ...epochFilter(voteEpoch) } },
          { $group: { _id: "$voterRole", count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    const currentEpoch = Number(latestStage?.resetEpoch ?? 0);
    if (currentEpoch !== voteEpoch) {
      // A reset_all occurred while this vote was in flight; scrub any pre-reset docs
      await Promise.all([
        votesCol.deleteMany({
          $or: [
            { resetEpoch: { $lt: currentEpoch } },
            { resetEpoch: { $exists: false } },
          ],
        }),
        progressCol.updateOne(
          { _id: targetTeamId },
          {
            $set: {
              teamId: targetTeamId,
              peerVotesCount: 0,
              adminVotesCount: 0,
              updatedAt: new Date(),
            },
          },
          { upsert: true }
        ),
      ]);
      invalidateEventSnapshot();
      return NextResponse.json(
        {
          error:
            "Scores were reset by an administrator. Please wait for the next round.",
        },
        { status: 409 }
      );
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

    invalidateEventSnapshot();

    return NextResponse.json({
      ok: true,
      targetTeamId,
      score: validation.score,
      updatedAt: now.toISOString(),
    });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("POST /api/votes error:", err);
    return NextResponse.json(
      { error: "Failed to record vote. Please try again." },
      { status: 500 }
    );
  }
}
