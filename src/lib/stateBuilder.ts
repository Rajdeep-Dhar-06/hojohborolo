import {
  getCollections,
  type AccountDoc,
  type StageStateDoc,
  type TeamDoc,
  type VoteDoc,
} from "@/lib/db";
import {
  computeRemainingMs,
  getEffectivePhase,
  type VoteRecord,
} from "@/lib/scoring";
import type {
  LiveStateResponse,
  MyVoteDTO,
  StageStateDTO,
  TeamDTO,
  UserSession,
  VoteProgressDTO,
} from "@/types/event";

const SNAPSHOT_TTL_MS = 400;

export interface EventSnapshot {
  stageDoc: StageStateDoc;
  stageState: StageStateDTO;
  resetEpoch: number;
  teamDocs: TeamDoc[];
  adminDocs: AccountDoc[];
  activeVotes: VoteDoc[];
  teams: TeamDTO[];
  voteRecords: VoteRecord[];
  progressByTeam: Record<string, VoteProgressDTO>;
  votesByTargetAndKey: Map<string, VoteDoc>;
}

const globalForSnapshot = globalThis as unknown as {
  __hojohboroloSnapshotCache?: { snapshot: EventSnapshot; expiresAt: number };
  __hojohboroloSnapshotInFlight?: Promise<EventSnapshot>;
  __hojohboroloSnapshotVersion?: number;
};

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
    leaderboardPublic: Boolean(doc.leaderboardPublic),
    updatedAt: toIso(doc.updatedAt) ?? new Date().toISOString(),
  };
}

export function buildVoterKey(session: UserSession): string {
  return session.role === "team" && session.teamId
    ? `team:${session.teamId}`
    : `admin:${session.email.toLowerCase()}`;
}

export function invalidateEventSnapshot(): void {
  globalForSnapshot.__hojohboroloSnapshotVersion =
    (globalForSnapshot.__hojohboroloSnapshotVersion ?? 0) + 1;
  globalForSnapshot.__hojohboroloSnapshotCache = undefined;
  globalForSnapshot.__hojohboroloSnapshotInFlight = undefined;
}

async function loadSnapshotFromDb(): Promise<EventSnapshot> {
  const {
    teams: teamsCol,
    accounts: accountsCol,
    stageState: stageCol,
    votes: votesCol,
  } = await getCollections();

  const [stageDoc, teamDocs, adminDocs, voteDocs] = await Promise.all([
    stageCol.findOne({ _id: 1 }),
    teamsCol.find({}).sort({ teamNumber: 1 }).toArray(),
    accountsCol.find({ role: "admin" }).sort({ email: 1 }).toArray(),
    votesCol.find({}).toArray(),
  ]);

  if (!stageDoc) {
    throw new Error(
      "stage_state document (_id=1) is missing. Run npm run db:migrate."
    );
  }

  const stageState = mapStageDoc(stageDoc);
  const resetEpoch = Number(stageDoc.resetEpoch ?? 0);
  const activeVotes = voteDocs.filter(
    (v) => Number(v.resetEpoch ?? 0) === resetEpoch
  );

  const teams: TeamDTO[] = teamDocs.map((t) => ({
    id: t._id,
    teamNumber: Number(t.teamNumber),
    name: t.name,
    projectTitle: t.projectTitle,
    hasPresented: Boolean(t.hasPresented),
    presentedAt: toIso(t.presentedAt),
  }));

  const progressByTeam: Record<string, VoteProgressDTO> = {};
  const latestUpdateByTeam = new Map<string, number>();

  for (const team of teams) {
    progressByTeam[team.id] = {
      teamId: team.id,
      peerVotesCount: 0,
      adminVotesCount: 0,
      updatedAt: stageState.updatedAt,
    };
    latestUpdateByTeam.set(team.id, Date.parse(stageState.updatedAt) || 0);
  }

  const votesByTargetAndKey = new Map<string, VoteDoc>();
  const voteRecords: VoteRecord[] = [];

  for (const v of activeVotes) {
    votesByTargetAndKey.set(`${v.targetTeamId}::${v.voterKey}`, v);
    voteRecords.push({
      targetTeamId: v.targetTeamId,
      voterKey: v.voterKey,
      voterRole: v.voterRole,
      voterTeamId: v.voterTeamId,
      score: Number(v.score),
    });

    const bucket = progressByTeam[v.targetTeamId];
    if (bucket) {
      if (v.voterRole === "admin") {
        bucket.adminVotesCount += 1;
      } else if (v.voterTeamId && v.voterTeamId !== v.targetTeamId) {
        bucket.peerVotesCount += 1;
      }

      const voteMs = v.updatedAt ? new Date(v.updatedAt).getTime() : 0;
      const prevMs = latestUpdateByTeam.get(v.targetTeamId) ?? 0;
      if (voteMs > prevMs) {
        latestUpdateByTeam.set(v.targetTeamId, voteMs);
        bucket.updatedAt = new Date(voteMs).toISOString();
      }
    }
  }

  return {
    stageDoc,
    stageState,
    resetEpoch,
    teamDocs,
    adminDocs,
    activeVotes,
    teams,
    voteRecords,
    progressByTeam,
    votesByTargetAndKey,
  };
}

/**
 * Returns a short-TTL (`400ms`), single-flight coalesced snapshot of event state
 * so concurrent 1.5s polling across 20-100 clients shares one Atlas round-trip.
 * Automatically invalidated on every vote or admin stage write.
 */
export async function getEventSnapshot(
  forceFresh = false
): Promise<EventSnapshot> {
  const now = Date.now();
  const cached = globalForSnapshot.__hojohboroloSnapshotCache;
  if (!forceFresh && cached && cached.expiresAt > now) {
    return cached.snapshot;
  }

  if (!forceFresh && globalForSnapshot.__hojohboroloSnapshotInFlight) {
    return globalForSnapshot.__hojohboroloSnapshotInFlight;
  }

  const startVersion = globalForSnapshot.__hojohboroloSnapshotVersion ?? 0;
  const promise = loadSnapshotFromDb()
    .then((snapshot) => {
      if (
        (globalForSnapshot.__hojohboroloSnapshotVersion ?? 0) === startVersion
      ) {
        globalForSnapshot.__hojohboroloSnapshotCache = {
          snapshot,
          expiresAt: Date.now() + SNAPSHOT_TTL_MS,
        };
      }
      return snapshot;
    })
    .finally(() => {
      if (globalForSnapshot.__hojohboroloSnapshotInFlight === promise) {
        globalForSnapshot.__hojohboroloSnapshotInFlight = undefined;
      }
    });

  globalForSnapshot.__hojohboroloSnapshotInFlight = promise;
  return promise;
}

export async function fetchLiveState(
  session: UserSession | null,
  options?: { forceFresh?: boolean }
): Promise<LiveStateResponse> {
  const snapshot = await getEventSnapshot(Boolean(options?.forceFresh));
  const serverNow = Date.now();
  const { stageState, teams, progressByTeam, votesByTargetAndKey } = snapshot;

  const effectivePhase = getEffectivePhase(stageState);
  const remainingMs = computeRemainingMs(stageState, serverNow);

  let myVote: MyVoteDTO | null = null;
  if (session && stageState.currentTeamId) {
    const voterKey = buildVoterKey(session);
    const voteDoc = votesByTargetAndKey.get(
      `${stageState.currentTeamId}::${voterKey}`
    );
    if (voteDoc) {
      myVote = {
        targetTeamId: voteDoc.targetTeamId,
        score: Number(voteDoc.score),
        isDefault: Boolean(voteDoc.isDefault),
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
