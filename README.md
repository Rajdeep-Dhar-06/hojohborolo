# Hojohborolo (Kernel 1.0) — Live Judging & Scoring Platform

Official live stage timer, crowd-powered peer voting, and OC judging platform for **Hojohborolo (Kernel 1.0) — Grand Finale** (Department of Information Technology, Jadavpur University).

---

## Features

- **250-Point Evaluation Model:**
  - **Organizing Committee (24% — 60 pts):** 2 OC admins score `0–30` each.
  - **Peer Crowd Voting (76% — 190 pts):** Remaining 19 finalist teams score `0–10` each (`1 vote per team`, self-voting blocked at both UI and API/MongoDB validation layers).
- **Live Stage Choreography:**
  - Admin chooses the presenting team → **3:00 pitch countdown** starts across all connected devices (server-clock synced).
  - Full admin controls: **Pause / Resume**, **Reset Timer**, **Start Voting Early**, **Auto-open voting at 0:00** toggle, **Force Close Voting**, **Re-open Voting (45s)**, and **Clear Podium**.
  - Live `"X / 19 Teams Voted • Y / 2 OC Judges Scored"` counter + admin-only real-time 20-team submission checklist.
- **Anonymity & Security:**
  - Individual team votes remain hidden from all participants (admins can audit full breakdown & export CSV).
  - Leaderboard stays **hidden (admins only)** until an admin explicitly publishes it.
  - Credentials (`accounts`) and raw votes (`votes`) are stored server-side in MongoDB behind HMAC-SHA256 `HttpOnly` sessions.
- **Dual Deployment:** Runs natively on **MongoDB Atlas + Vercel** **or** self-hosted via **Docker Compose** (MongoDB 7 + Next.js standalone) with automatic 1.5s polling sync.

---

## 1. Configure Roster & Access Codes (Before Event Day)

Edit [`src/config/roster.ts`](src/config/roster.ts):
1. Update `ADMIN_ROSTER` with the **2 OC judge emails** and their access codes.
2. Update `TEAM_ROSTER` with the **20 finalist team names, leader emails, and unique team access codes**.
3. Timing or scoring constants (such as the `45_000` ms voting duration) can be adjusted in [`src/config/event.ts`](src/config/event.ts).

> Re-running `npm run db:seed` updates team names, leader emails, and access codes **without** deleting recorded votes.

---

## 2. Option A — Deploy with MongoDB Atlas + Vercel (Recommended)

1. **Create a MongoDB Atlas cluster** (free M0 tier works) and allow network access (`0.0.0.0/0` for Vercel serverless functions).
2. Copy `.env.example` to `.env.local` and fill in:
   - `MONGODB_URI`: Your MongoDB Atlas connection string (`mongodb+srv://...`).
   - `MONGODB_DB`: `hojohborolo` (or your preferred database name).
   - `SESSION_SECRET`: Any random 32+ character string (`openssl rand -hex 32`).
3. Create indexes, initialize `stage_state`, and seed the 20 teams & 2 admins:
   ```bash
   npm install
   npm run db:setup
   ```
4. **Deploy to Vercel:**
   - Import the repo in Vercel and add the same environment variables (`MONGODB_URI`, `MONGODB_DB`, `SESSION_SECRET`).
   - Deploy — Vercel handles HTTPS and scaling for 50+ concurrent users out of the box.

---

## 3. Option B — Self-Hosting (Docker Compose or Local MongoDB)

To run completely offline/self-hosted on a VPS or campus laptop with MongoDB 7:

```bash
# 1. Start MongoDB 7 + Next.js standalone app
docker compose up -d --build

# 2. Initialize indexes, stage_state, and seed the 20 teams & 2 admin accounts
MONGODB_URI=mongodb://localhost:27017/hojohborolo npm run db:setup
```

The app runs on `http://localhost:3000` and syncs all clients automatically via lightweight 1.5-second polling.

---

## 4. Routes

| Route | Purpose |
| :--- | :--- |
| `/` | Email + Access Code login for Team Leaders & OC Admins |
| `/vote` | Mobile-first Team Leader podium countdown, `0–10` voting grid & public leaderboard |
| `/admin` | OC Admin stage controller, `0–30` judge scoring, live 20-team checklist, audit & CSV export |
| `/stage` | Auditorium 16:9 projector view (timer, live vote bar, and final leaderboard reveal) |
| `/results` | Public standings page once published by the OC |

---

## 5. Verification Commands

```bash
npm test        # Unit tests (scoring math, self-vote guard, timer state, HMAC sessions)
npm run typecheck
npm run lint
npm run build
```
