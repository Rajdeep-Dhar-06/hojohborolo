import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { DatabaseConfigError } from "@/lib/db";
import { aggregateLeaderboard } from "@/lib/scoring";
import { getEventSnapshot } from "@/lib/stateBuilder";
import type { LeaderboardResponse } from "@/types/event";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const forceFresh = req.nextUrl.searchParams.get("fresh") === "1";
    const [session, snapshot] = await Promise.all([
      getSession(),
      getEventSnapshot(forceFresh),
    ]);

    const isPublic = snapshot.stageState.leaderboardPublic;
    const updatedAt = snapshot.stageState.updatedAt;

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

    const entries = aggregateLeaderboard(snapshot.teams, snapshot.voteRecords);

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
