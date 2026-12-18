import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { PRESENTATION_DURATION_MS } from "../src/config/event";
import {
  connectMongoClient,
  resolveMongoDbName,
  type AccountDoc,
  type StageStateDoc,
  type TeamDoc,
  type TeamVoteProgressDoc,
  type VoteDoc,
} from "../src/lib/db";

loadDotenv({ path: path.resolve(process.cwd(), ".env.local") });
loadDotenv({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (!mongoUri) {
    console.error("ERROR: MONGODB_URI is not set in .env.local or environment.");
    process.exit(1);
  }

  const client = await connectMongoClient(mongoUri, {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
  });

  try {
    const db = client.db(resolveMongoDbName(mongoUri));

    const teams = db.collection<TeamDoc>("teams");
    const accounts = db.collection<AccountDoc>("accounts");
    const stageState = db.collection<StageStateDoc>("stage_state");
    const votes = db.collection<VoteDoc>("votes");
    const teamVoteProgress =
      db.collection<TeamVoteProgressDoc>("team_vote_progress");

    await Promise.all([
      teams.createIndex({ teamNumber: 1 }, { unique: true }),
      accounts.createIndex({ email: 1 }, { unique: true }),
      accounts.createIndex(
        { teamId: 1 },
        {
          unique: true,
          partialFilterExpression: { teamId: { $type: "string" } },
        }
      ),
      votes.createIndex({ targetTeamId: 1, voterKey: 1 }, { unique: true }),
      votes.createIndex({ targetTeamId: 1 }),
      teamVoteProgress.createIndex({ teamId: 1 }, { unique: true }),
    ]);

    await stageState.updateOne(
      { _id: 1 },
      {
        $setOnInsert: {
          _id: 1,
          phase: "idle",
          currentTeamId: null,
          timerDurationMs: PRESENTATION_DURATION_MS,
          timerEndsAt: null,
          remainingMsWhenPaused: null,
          isPaused: false,
          leaderboardPublic: false,
          updatedAt: new Date(),
        },
        $unset: {
          autoOpenVoting: "",
        },
      },
      { upsert: true }
    );

    console.log(
      `MongoDB indexes and stage_state initialized on database "${db.databaseName}".`
    );
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("MongoDB migration failed:", err);
  process.exit(1);
});
