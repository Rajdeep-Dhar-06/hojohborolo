import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { VOTING_NETWORK_GRACE_MS } from "@/config/event";
import { requireSession } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { isMemoryDbEnabled, memoryStore } from "@/lib/memoryStore";
import { isVotingWindowOpen, validateVoteSubmission } from "@/lib/scoring";
import { buildVoterKey, mapStageDoc } from "@/lib/stateBuilder";

export const dynamic = "force-dynamic";

const voteSchema = z.object({
  targetTeamId: z.string().trim().min(1).max(64),
  score: z.number().int(),
});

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

    if (isMemoryDbEnabled()) {
      const memResult = memoryStore.submitVote(session, targetTeamId, score);
      if (!memResult.ok) {
        return NextResponse.json(
          { error: memResult.error },
          { status: memResult.status }
        );
      }
      return NextResponse.json(memResult);
    }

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

    const [stageDoc, targetTeam] = await Promise.all([
      session.role === "team" ? stageCol.findOne({ _id: 1 }) : Promise.resolve(null),
      teamsCol.findOne({ _id: targetTeamId }, { projection: { _id: 1 } }),
    ]);

    if (!targetTeam) {
      return NextResponse.json(
        { error: "Target team not found." },
        { status: 404 }
      );
    }

    const serverNow = Date.now();

    if (session.role === "team") {
      if (!stageDoc) {
        return NextResponse.json(
          { error: "Stage state is not initialized." },
          { status: 503 }
        );
      }

      const stage = mapStageDoc(stageDoc);

      if (stage.currentTeamId !== targetTeamId) {
        return NextResponse.json(
          { error: "This team is no longer on the active voting podium." },
          { status: 409 }
        );
      }

      if (!isVotingWindowOpen(stage, serverNow, VOTING_NETWORK_GRACE_MS)) {
        const reason = stage.isPaused
          ? "Voting is currently paused by an admin."
          : "Voting lines are closed.";
        return NextResponse.json({ error: reason }, { status: 403 });
      }
    }

    const now = new Date(serverNow);
    const voterKey = buildVoterKey(session);

    await votesCol.updateOne(
      { targetTeamId, voterKey },
      {
        $set: {
          voterRole: session.role,
          voterTeamId: session.role === "team" ? session.teamId : null,
          voterEmail: session.email,
          score: validation.score,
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

    const [peerVotesCount, adminVotesCount] = await Promise.all([
      votesCol.countDocuments({ targetTeamId, voterRole: "team" }),
      votesCol.countDocuments({ targetTeamId, voterRole: "admin" }),
    ]);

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
