import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { isMemoryDbEnabled, memoryStore } from "@/lib/memoryStore";
import { aggregateLeaderboard, type VoteRecord } from "@/lib/scoring";
import type { LeaderboardResponse, TeamDTO } from "@/types/event";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();

    if (isMemoryDbEnabled()) {
      return NextResponse.json(memoryStore.getLeaderboard(session), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const {
      stageState: stageCol,
      teams: teamsCol,
      votes: votesCol,
    } = await getCollections();

    const stage = await stageCol.findOne(
      { _id: 1 },
      { projection: { leaderboardPublic: 1, updatedAt: 1 } }
    );

    const isPublic = Boolean(stage?.leaderboardPublic);
    const updatedAt = stage?.updatedAt
      ? new Date(stage.updatedAt).toISOString()
      : new Date().toISOString();

    if (session?.role !== "admin" && !isPublic) {
      const locked: LeaderboardResponse = {
        public: false,
        entries: [],
        updatedAt,
      };
      return NextResponse.json(locked, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const [teamDocs, voteDocs] = await Promise.all([
      teamsCol.find({}).sort({ teamNumber: 1 }).toArray(),
      votesCol
        .find(
          {},
          {
            projection: {
              targetTeamId: 1,
              voterKey: 1,
              voterRole: 1,
              voterTeamId: 1,
              score: 1,
            },
          }
        )
        .toArray(),
    ]);

    const teams: TeamDTO[] = teamDocs.map((t) => ({
      id: t._id,
      teamNumber: Number(t.teamNumber),
      name: t.name,
      projectTitle: t.projectTitle,
      hasPresented: Boolean(t.hasPresented),
      presentedAt: t.presentedAt
        ? new Date(t.presentedAt).toISOString()
        : null,
    }));

    const votes: VoteRecord[] = voteDocs.map((v) => ({
      targetTeamId: v.targetTeamId,
      voterKey: v.voterKey,
      voterRole: v.voterRole,
      voterTeamId: v.voterTeamId,
      score: Number(v.score),
    }));

    const entries = aggregateLeaderboard(teams, votes);

    const response: LeaderboardResponse = {
      public: isPublic,
      entries,
      updatedAt,
    };

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("GET /api/leaderboard error:", err);
    return NextResponse.json(
      { error: "Failed to load leaderboard." },
      { status: 500 }
    );
  }
}
