import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { DatabaseConfigError } from "@/lib/db";
import { fetchLiveState } from "@/lib/stateBuilder";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    const state = await fetchLiveState(session);
    return NextResponse.json(state, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("GET /api/state error:", err);
    return NextResponse.json(
      { error: "Database unreachable or not initialized." },
      { status: 503 }
    );
  }
}
