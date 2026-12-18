export const EVENT_NAME = "Hojohborolo";
export const EVENT_EDITION = "Kernel 1.0 — Grand Finale";
export const EVENT_ORG =
  "Department of Information Technology · Jadavpur University";
export const EVENT_VENUE =
  "SMCC Building, Jadavpur University, Salt Lake Campus";
export const EVENT_DATE = "19 December 2026";
export const EVENT_TIME = "2:30 PM – 5:30 PM";

export const PRESENTATION_DURATION_MS = 3 * 60 * 1000; // 3 minutes
export const VOTING_DURATION_MS = 45 * 1000; // 45 seconds

export const TOTAL_TEAMS = 20;
export const PEERS_PER_TEAM = 19;
export const TOTAL_ADMINS = 2;

export const MIN_SCORE = 0;
export const MAX_PEER_SCORE = 10;
export const DEFAULT_MISSED_PEER_SCORE = 5;
export const MAX_ADMIN_SCORE = 30;
export const MAX_OC_TOTAL = TOTAL_ADMINS * MAX_ADMIN_SCORE; // 60
export const MAX_PEER_TOTAL = PEERS_PER_TEAM * MAX_PEER_SCORE; // 190
export const MAX_GRAND_TOTAL = MAX_OC_TOTAL + MAX_PEER_TOTAL; // 250
