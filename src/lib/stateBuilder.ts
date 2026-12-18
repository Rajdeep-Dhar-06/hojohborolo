import { VOTING_NETWORK_GRACE_MS } from "@/config/event";
import { getCollections, type StageStateDoc } from "@/lib/db";
import { computeRemainingMs, getEffectivePhase } from "@/lib/scoring";
import type {
  LiveStateResponse,
  MyVoteDTO,
  StageStateDTO,
  TeamDTO,
  UserSession,
  VoteProgressDTO,
} from "@/types/event";

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

export function mapStageDoc(doc: StageStateDoc): StageStateDTO {
  return {
    phase: doc.phase,
    currentTeamId: doc.currentTeamId ?? null,
    timerDurationMs: Number(doc.timerDurationMs),
    timerEndsAt: toIso(doc.timerEndsAt),
    remainingMsWhenPaused:
      doc.remainingMsWhenPaused !== null &&
      doc.remainingMsWhenPaused !== undefined
        ? Number(doc.remainingMsWhenPaused)
        : null,
    isPaused: Boolean(doc.isPaused),
    autoOpenVoting: Boolean(doc.autoOpenVoting),
    leaderboardPublic: Boolean(doc.leaderboardPublic),
    updatedAt: toIso(doc.updatedAt) ?? new Date().toISOString(),
  };
}

export function buildVoterKey(session: UserSession): string {
  return session.role === "team" && session.teamId
    ? `team:${session.teamId}`
    : `admin:${session.email.toLowerCase()}`;
}

export async function fetchLiveState(
  session: UserSession | null,
  options?: { skipLazyFinalize?: boolean }
): Promise<LiveStateResponse> {
  const { teams: teamsCol, stageState: stageCol, teamVoteProgress: progressCol, votes: votesCol } =
    await getCollections();

  const serverNow = Date.now();

  const [stageDocInitial, teamDocs, progressDocs] = await Promise.all([
    stageCol.findOne({ _id: 1 }),
    teamsCol.find({}).sort({ teamNumber: 1 }).toArray(),
    progressCol.find({}).toArray(),
  ]);

  let stageDoc = stageDocInitial;
  if (!stageDoc) {
    throw new Error(
      "stage_state document (_id=1) is missing. Run npm run db:migrate."
    );
  }

  // Server-side lazy finalization on top-level reads once voting + grace window expires
  if (
    !options?.skipLazyFinalize &&
    stageDoc.phase === "voting" &&
    !stageDoc.isPaused &&
    stageDoc.timerEndsAt !== null
  ) {
    const endsAtMs = new Date(stageDoc.timerEndsAt).getTime();
    if (
      !Number.isNaN(endsAtMs) &&
      serverNow >= endsAtMs + VOTING_NETWORK_GRACE_MS
    ) {
      const cutoff = new Date(serverNow - VOTING_NETWORK_GRACE_MS);
      const finalizedDoc = await stageCol.findOneAndUpdate(
        {
          _id: 1,
          phase: "voting",
          isPaused: false,
          timerEndsAt: { $ne: null, $lte: cutoff },
        },
        {
          $set: {
            phase: "closed",
            timerEndsAt: null,
            remainingMsWhenPaused: null,
            isPaused: false,
            updatedAt: new Date(serverNow),
          },
        },
        { returnDocument: "after" }
      );

      if (finalizedDoc) {
        stageDoc = finalizedDoc;
        if (stageDoc.currentTeamId) {
          const presentedAt = new Date(serverNow);
          await Promise.all([
            teamsCol.updateOne(
              { _id: stageDoc.currentTeamId, presentedAt: null },
              { $set: { hasPresented: true, presentedAt } }
            ),
            teamsCol.updateOne(
              { _id: stageDoc.currentTeamId },
              { $set: { hasPresented: true } }
            ),
          ]);
          const updatedTeam = teamDocs.find(
            (t) => t._id === stageDoc!.currentTeamId
          );
          if (updatedTeam) {
            updatedTeam.hasPresented = true;
            if (!updatedTeam.presentedAt) {
              updatedTeam.presentedAt = presentedAt;
            }
          }
        }
      }
    }
  }

  const stageState = mapStageDoc(stageDoc);
  const effectivePhase = getEffectivePhase(stageState, serverNow);
  const remainingMs = computeRemainingMs(stageState, serverNow);

  const teams: TeamDTO[] = teamDocs.map((t) => ({
    id: t._id,
    teamNumber: Number(t.teamNumber),
    name: t.name,
    projectTitle: t.projectTitle,
    hasPresented: Boolean(t.hasPresented),
    presentedAt: toIso(t.presentedAt),
  }));

  const progressByTeam: Record<string, VoteProgressDTO> = {};
  for (const row of progressDocs) {
    progressByTeam[row.teamId] = {
      teamId: row.teamId,
      peerVotesCount: Number(row.peerVotesCount),
      adminVotesCount: Number(row.adminVotesCount),
      updatedAt: toIso(row.updatedAt) ?? new Date(serverNow).toISOString(),
    };
  }

  let myVote: MyVoteDTO | null = null;
  if (session && stageState.currentTeamId) {
    const voterKey = buildVoterKey(session);
    const voteDoc = await votesCol.findOne({
      targetTeamId: stageState.currentTeamId,
      voterKey,
    });
    if (voteDoc) {
      myVote = {
        targetTeamId: voteDoc.targetTeamId,
        score: Number(voteDoc.score),
        updatedAt:
          toIso(voteDoc.updatedAt) ?? new Date(serverNow).toISOString(),
      };
    }
  }

  return {
    serverNow,
    effectivePhase,
    remainingMs,
    stageState,
    teams,
    progressByTeam,
    myVote,
  };
}
