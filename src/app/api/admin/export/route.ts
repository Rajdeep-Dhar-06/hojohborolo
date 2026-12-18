import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { DatabaseConfigError, getCollections, type TeamDoc } from "@/lib/db";
import { aggregateLeaderboard, type VoteRecord } from "@/lib/scoring";
import type { TeamDTO } from "@/types/event";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const { teams: teamsCol, votes: votesCol } = await getCollections();
    const [teamDocs, voteDocs] = await Promise.all([
      teamsCol.find({}).sort({ teamNumber: 1 }).toArray(),
      votesCol.find({}).toArray(),
    ]);

    const teamById = new Map<string, TeamDoc>(teamDocs.map((t) => [t._id, t]));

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

    const sortedVotes = [...voteDocs].sort((a, b) => {
      const targetNumA = teamById.get(a.targetTeamId)?.teamNumber ?? 999;
      const targetNumB = teamById.get(b.targetTeamId)?.teamNumber ?? 999;
      if (targetNumA !== targetNumB) return targetNumA - targetNumB;
      if (a.voterRole !== b.voterRole) {
        return a.voterRole === "admin" ? -1 : 1;
      }
      const voterNumA = a.voterTeamId
        ? teamById.get(a.voterTeamId)?.teamNumber ?? 999
        : 0;
      const voterNumB = b.voterTeamId
        ? teamById.get(b.voterTeamId)?.teamNumber ?? 999
        : 0;
      return voterNumA - voterNumB;
    });

    const voteRecords: VoteRecord[] = sortedVotes.map((v) => ({
      targetTeamId: v.targetTeamId,
      voterKey: v.voterKey,
      voterRole: v.voterRole,
      voterTeamId: v.voterTeamId,
      score: Number(v.score),
    }));

    const leaderboard = aggregateLeaderboard(teams, voteRecords);

    const lines: string[] = [];
    lines.push("HOJOHBOROLO (KERNEL 1.0) — LEADERBOARD SUMMARY");
    lines.push(
      [
        "Rank",
        "Team #",
        "Team Name",
        "Project Title",
        "Presented",
        "OC Score (/60)",
        "Peer Score (/190)",
        "Total Score (/250)",
        "Admin Votes",
        "Peer Votes",
      ]
        .map(csvCell)
        .join(",")
    );

    for (const row of leaderboard) {
      lines.push(
        [
          row.rank,
          row.teamNumber,
          row.teamName,
          row.projectTitle,
          row.hasPresented ? "Yes" : "No",
          row.ocScore,
          row.peerScore,
          row.totalScore,
          row.adminVotesCount,
          row.peerVotesCount,
        ]
          .map(csvCell)
          .join(",")
      );
    }

    lines.push("");
    lines.push("INDIVIDUAL VOTE AUDIT LOG");
    lines.push(
      [
        "Target Team",
        "Voter Role",
        "Voter Team",
        "Voter Email",
        "Score",
        "Source",
        "Updated At (ISO)",
      ]
        .map(csvCell)
        .join(",")
    );

    for (const v of sortedVotes) {
      lines.push(
        [
          teamById.get(v.targetTeamId)?.name ?? v.targetTeamId,
          v.voterRole,
          v.voterTeamId
            ? teamById.get(v.voterTeamId)?.name ?? v.voterTeamId
            : "OC Judge",
          v.voterEmail,
          Number(v.score),
          v.isDefault ? "Default (5)" : "Submitted",
          new Date(v.updatedAt).toISOString(),
        ]
          .map(csvCell)
          .join(",")
      );
    }

    const csv = lines.join("\r\n");
    const dateStamp = new Date().toISOString().slice(0, 10).replaceAll("-", "");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="hojohborolo-scores-${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("GET /api/admin/export error:", err);
    return NextResponse.json(
      { error: "Failed to export CSV." },
      { status: 500 }
    );
  }
}
