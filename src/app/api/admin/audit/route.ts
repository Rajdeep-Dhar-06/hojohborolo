import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { DatabaseConfigError, type TeamDoc, type VoteDoc } from "@/lib/db";
import { getEventSnapshot } from "@/lib/stateBuilder";
import type {
  AdminAuditResponse,
  AdminChecklistItem,
  AuditChecklistItem,
  DetailedVoteRow,
} from "@/types/event";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const forceFresh = req.nextUrl.searchParams.get("fresh") === "1";
    const { stageState, teamDocs, adminDocs, activeVotes } =
      await getEventSnapshot(forceFresh);

    const currentTeamId = stageState.currentTeamId;
    const teamById = new Map<string, TeamDoc>(teamDocs.map((t) => [t._id, t]));
    const adminDisplayByEmail = new Map<string, string>(
      adminDocs.map((a) => [a.email.toLowerCase(), a.displayName])
    );

    const sortedVotes = [...activeVotes].sort((a, b) => {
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
      if (voterNumA !== voterNumB) return voterNumA - voterNumB;
      return a.voterEmail.localeCompare(b.voterEmail);
    });

    const currentTeamVotesByTeamId = new Map<string, VoteDoc>();
    const currentTeamVotesByAdminEmail = new Map<string, VoteDoc>();

    const detailedVotes: DetailedVoteRow[] = sortedVotes.map((row) => {
      if (currentTeamId && row.targetTeamId === currentTeamId) {
        if (row.voterRole === "team" && row.voterTeamId) {
          currentTeamVotesByTeamId.set(row.voterTeamId, row);
        } else if (row.voterRole === "admin") {
          currentTeamVotesByAdminEmail.set(row.voterEmail.toLowerCase(), row);
        }
      }

      const targetTeam = teamById.get(row.targetTeamId);
      const voterTeam = row.voterTeamId ? teamById.get(row.voterTeamId) : null;
      const voterLabel =
        row.voterRole === "admin"
          ? adminDisplayByEmail.get(row.voterEmail.toLowerCase()) ||
            row.voterEmail
          : voterTeam?.name || `Team ${voterTeam?.teamNumber ?? "?"}`;

      return {
        targetTeamId: row.targetTeamId,
        targetTeamNumber: Number(targetTeam?.teamNumber ?? 0),
        targetTeamName: targetTeam?.name ?? row.targetTeamId,
        voterRole: row.voterRole,
        voterLabel,
        voterEmail: row.voterEmail,
        score: Number(row.score),
        isDefault: Boolean(row.isDefault),
        updatedAt: new Date(row.updatedAt).toISOString(),
      };
    });

    const teamChecklist: AuditChecklistItem[] = teamDocs.map((t) => {
      if (currentTeamId === t._id) {
        return {
          teamId: t._id,
          teamNumber: Number(t.teamNumber),
          teamName: t.name,
          status: "presenting",
          score: null,
          isDefault: false,
          updatedAt: null,
        };
      }
      const found = currentTeamVotesByTeamId.get(t._id);
      return {
        teamId: t._id,
        teamNumber: Number(t.teamNumber),
        teamName: t.name,
        status: found ? "voted" : "pending",
        score: found ? Number(found.score) : null,
        isDefault: Boolean(found?.isDefault),
        updatedAt: found ? new Date(found.updatedAt).toISOString() : null,
      };
    });

    const adminChecklist: AdminChecklistItem[] = adminDocs.map((a) => {
      const found = currentTeamVotesByAdminEmail.get(a.email.toLowerCase());
      return {
        email: a.email,
        displayName: a.displayName,
        status: found ? "voted" : "pending",
        score: found ? Number(found.score) : null,
        updatedAt: found ? new Date(found.updatedAt).toISOString() : null,
      };
    });

    const response: AdminAuditResponse = {
      currentTeamId,
      teamChecklist,
      adminChecklist,
      detailedVotes,
    };

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("GET /api/admin/audit error:", err);
    return NextResponse.json(
      { error: "Failed to load audit data." },
      { status: 500 }
    );
  }
}
