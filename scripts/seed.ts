import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { ADMIN_ROSTER, TEAM_ROSTER } from "../src/config/roster";
import {
  connectMongoClient,
  resolveMongoDbName,
  type AccountDoc,
  type TeamDoc,
  type TeamVoteProgressDoc,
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
    const teamVoteProgress =
      db.collection<TeamVoteProgressDoc>("team_vote_progress");
    const now = new Date();

    // 1. Upsert all 20 teams + initialize progress docs without overwriting recorded votes
    for (const team of TEAM_ROSTER) {
      await teams.updateOne(
        { _id: team.id },
        {
          $set: {
            teamNumber: team.teamNumber,
            name: team.name,
            projectTitle: team.projectTitle,
          },
          $setOnInsert: {
            _id: team.id,
            hasPresented: false,
            presentedAt: null,
          },
        },
        { upsert: true }
      );

      await teamVoteProgress.updateOne(
        { _id: team.id },
        {
          $setOnInsert: {
            _id: team.id,
            teamId: team.id,
            peerVotesCount: 0,
            adminVotesCount: 0,
            updatedAt: now,
          },
        },
        { upsert: true }
      );
    }

    // 2. Sync team leader accounts (clean up old email if a team's leader email changed)
    const activeEmails = new Set<string>();
    for (const team of TEAM_ROSTER) {
      const normalizedEmail = team.leaderEmail.trim().toLowerCase();
      activeEmails.add(normalizedEmail);

      await accounts.deleteMany({
        teamId: team.id,
        email: { $ne: normalizedEmail },
      });

      await accounts.updateOne(
        { _id: normalizedEmail },
        {
          $set: {
            email: normalizedEmail,
            role: "team",
            displayName: team.leaderName,
            teamId: team.id,
            accessCode: team.accessCode.trim(),
          },
          $setOnInsert: {
            _id: normalizedEmail,
          },
        },
        { upsert: true }
      );
    }

    // 3. Upsert admin accounts and prune removed emails
    for (const admin of ADMIN_ROSTER) {
      const normalizedEmail = admin.email.trim().toLowerCase();
      activeEmails.add(normalizedEmail);

      await accounts.updateOne(
        { _id: normalizedEmail },
        {
          $set: {
            email: normalizedEmail,
            role: "admin",
            displayName: admin.displayName,
            teamId: null,
            accessCode: admin.accessCode.trim(),
          },
          $setOnInsert: {
            _id: normalizedEmail,
          },
        },
        { upsert: true }
      );
    }

    await accounts.deleteMany({
      email: { $nin: Array.from(activeEmails) },
    });

    console.log(
      `Seeded ${TEAM_ROSTER.length} teams and ${ADMIN_ROSTER.length} admins in MongoDB database "${db.databaseName}".`
    );
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("MongoDB seed failed:", err);
  process.exit(1);
});
