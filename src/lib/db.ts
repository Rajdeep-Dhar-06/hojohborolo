import dns from "node:dns";
import {
  MongoClient,
  type Collection,
  type Db,
  type MongoClientOptions,
} from "mongodb";
import type { StagePhase, UserRole } from "@/types/event";

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

export interface TeamDoc {
  _id: string;
  teamNumber: number;
  name: string;
  projectTitle: string;
  hasPresented: boolean;
  presentedAt: Date | null;
}

export interface AccountDoc {
  _id: string;
  email: string;
  role: UserRole;
  displayName: string;
  teamId: string | null;
  accessCode: string;
}

export interface StageStateDoc {
  _id: number;
  phase: StagePhase;
  currentTeamId: string | null;
  timerDurationMs: number;
  timerEndsAt: Date | null;
  remainingMsWhenPaused: number | null;
  isPaused: boolean;
  leaderboardPublic: boolean;
  resetEpoch?: number;
  updatedAt: Date;
}

export interface VoteDoc {
  targetTeamId: string;
  voterKey: string;
  voterRole: UserRole;
  voterTeamId: string | null;
  voterEmail: string;
  score: number;
  isDefault?: boolean;
  resetEpoch?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TeamVoteProgressDoc {
  _id: string;
  teamId: string;
  peerVotesCount: number;
  adminVotesCount: number;
  updatedAt: Date;
}

export interface VoteArchiveDoc {
  archivedAt: Date;
  archivedBy: string;
  resetEpochBefore: number;
  voteCount: number;
  teams: TeamDoc[];
  votes: VoteDoc[];
}

export interface MongoCollections {
  teams: Collection<TeamDoc>;
  accounts: Collection<AccountDoc>;
  stageState: Collection<StageStateDoc>;
  votes: Collection<VoteDoc>;
  teamVoteProgress: Collection<TeamVoteProgressDoc>;
  voteArchives: Collection<VoteArchiveDoc>;
}

const globalForMongo = globalThis as unknown as {
  __hojohboroloMongoClientPromise?: Promise<MongoClient>;
};

export function resolveMongoDbName(uri: string): string {
  const configured = process.env.MONGODB_DB?.trim();
  if (configured) return configured;

  const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/i);
  if (match?.[1]) {
    return decodeURIComponent(match[1]);
  }
  return "hojohborolo";
}

const DEFAULT_MONGO_OPTIONS: MongoClientOptions = {
  maxPoolSize: process.env.VERCEL ? 15 : 30,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 8_000,
  connectTimeoutMS: 8_000,
};

function isSrvDnsError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { syscall?: string; code?: string; message?: string };
  return (
    e.syscall === "querySrv" ||
    e.syscall === "queryTxt" ||
    (typeof e.message === "string" &&
      (e.message.includes("querySrv") || e.message.includes("queryTxt")))
  );
}

/**
 * Connects a MongoClient, falling back to public DNS servers if Node's c-ares
 * SRV resolver is refused by a local/IPv6 ISP DNS server (common on Windows).
 */
export async function connectMongoClient(
  uri: string,
  options: MongoClientOptions = DEFAULT_MONGO_OPTIONS
): Promise<MongoClient> {
  const client = new MongoClient(uri, options);
  try {
    return await client.connect();
  } catch (err) {
    await client.close().catch(() => {});
    if (uri.startsWith("mongodb+srv://") && isSrvDnsError(err)) {
      dns.setServers(["8.8.8.8", "1.1.1.1"]);
      const retryClient = new MongoClient(uri, options);
      return await retryClient.connect();
    }
    throw err;
  }
}

function getClientPromise(): Promise<MongoClient> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    throw new DatabaseConfigError(
      "MONGODB_URI is not configured. Set it in .env.local or environment variables."
    );
  }

  if (!globalForMongo.__hojohboroloMongoClientPromise) {
    globalForMongo.__hojohboroloMongoClientPromise = connectMongoClient(
      mongoUri,
      DEFAULT_MONGO_OPTIONS
    ).catch((err) => {
      globalForMongo.__hojohboroloMongoClientPromise = undefined;
      throw err;
    });
  }

  return globalForMongo.__hojohboroloMongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    throw new DatabaseConfigError(
      "MONGODB_URI is not configured. Set it in .env.local or environment variables."
    );
  }
  const client = await getClientPromise();
  return client.db(resolveMongoDbName(mongoUri));
}

export async function getCollections(): Promise<MongoCollections> {
  const db = await getDb();
  return {
    teams: db.collection<TeamDoc>("teams"),
    accounts: db.collection<AccountDoc>("accounts"),
    stageState: db.collection<StageStateDoc>("stage_state"),
    votes: db.collection<VoteDoc>("votes"),
    teamVoteProgress: db.collection<TeamVoteProgressDoc>("team_vote_progress"),
    voteArchives: db.collection<VoteArchiveDoc>("vote_archives"),
  };
}
