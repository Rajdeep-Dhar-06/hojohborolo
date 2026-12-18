import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { DatabaseConfigError, getCollections, type TeamDoc } from "@/lib/db";
import { isMemoryDbEnabled, memoryStore } from "@/lib/memoryStore";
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

    let teams: TeamDTO[];
    let voteRows: Array<{
      target_team_id: string;
      target_team_name: string;
      voter_key: string;
      voter_role: "admin" | "team";
      voter_team_id: string | null;
      voter_team_name: string | null;
      voter_email: string;
      score: number;
      updated_at: Date | string;
    }>;

    if (isMemoryDbEnabled()) {
      const memData = memoryStore.getExportRows();
      teams = memData.teams;
      voteRows = memData.votes;
    } else {
      const { teams: teamsCol, votes: votesCol } = await getCollections();
      const [teamDocs, voteDocs] = await Promise.all([
        teamsCol.find({}).sort({ teamNumber: 1 }).toArray(),
        votesCol.find({}).toArray(),
      ]);

      const teamById = new Map<string, TeamDoc>(
        teamDocs.map((t) => [t._id, t])
      );

      teams = teamDocs.map((t) => ({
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

      voteRows = sortedVotes.map((v) => ({
        target_team_id: v.targetTeamId,
        target_team_name: teamById.get(v.targetTeamId)?.name ?? v.targetTeamId,
        voter_key: v.voterKey,
        voter_role: v.voterRole,
        voter_team_id: v.voterTeamId,
        voter_team_name: v.voterTeamId
          ? teamById.get(v.voterTeamId)?.name ?? null
          : null,
        voter_email: v.voterEmail,
        score: Number(v.score),
        updated_at: v.updatedAt,
      }));
    }

    const voteRecords: VoteRecord[] = voteRows.map((v) => ({
      targetTeamId: v.target_team_id,
      voterKey: v.voter_key,
      voterRole: v.voter_role,
      voterTeamId: v.voter_team_id,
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
        "Updated At (ISO)",
      ]
        .map(csvCell)
        .join(",")
    );

    for (const v of voteRows) {
      lines.push(
        [
          v.target_team_name,
          v.voter_role,
          v.voter_team_name ?? "OC Judge",
          v.voter_email,
          v.score,
          new Date(v.updated_at).toISOString(),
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
