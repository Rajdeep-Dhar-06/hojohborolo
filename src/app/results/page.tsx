"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BrandHeader } from "@/components/BrandHeader";
import { LeaderboardTable } from "@/components/LeaderboardTable";
import { Badge, Button, buttonClasses, Card, Notice } from "@/components/ui";
import {
  EVENT_DATE,
  EVENT_EDITION,
  EVENT_NAME,
  EVENT_ORG,
  MAX_GRAND_TOTAL,
  MAX_OC_TOTAL,
  MAX_PEER_TOTAL,
  TOTAL_TEAMS,
} from "@/config/event";
import { useLiveEvent } from "@/hooks/useLiveEvent";
import type { LeaderboardResponse } from "@/types/event";

const PODIUM_BADGE: Record<number, { label: string; tone: "warning" | "neutral" }> = {
  1: { label: "1st Place", tone: "warning" },
  2: { label: "2nd Place", tone: "neutral" },
  3: { label: "3rd Place", tone: "neutral" },
};

export default function ResultsPage() {
  const { state, connectionMode, loading, error } = useLiveEvent();
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null
  );

  const isPublic = Boolean(state?.stageState.leaderboardPublic);
  const stageUpdatedAt = state?.stageState.updatedAt ?? "";

  const fetchResults = useCallback(async (fresh = false) => {
    try {
      const res = await fetch(
        fresh ? "/api/leaderboard?fresh=1" : "/api/leaderboard",
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as LeaderboardResponse;
      if (data.public) {
        setLeaderboard(data);
      } else {
        setLeaderboard(null);
      }
    } catch {
      // Ignore transient refresh failure
    }
  }, []);

  useEffect(() => {
    if (isPublic) {
      void fetchResults();
    } else {
      setLeaderboard(null);
    }
  }, [isPublic, stageUpdatedAt, fetchResults]);

  const presentedCount =
    state?.teams.filter((t) => t.hasPresented).length ?? 0;
  const totalTeams = state?.teams.length ?? TOTAL_TEAMS;
  const entries = leaderboard?.entries ?? [];
  const topThree = entries.slice(0, 3);

  return (
    <div className="min-h-screen">
      <BrandHeader connectionMode={connectionMode} />

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E2D9] pb-6 dark:border-[#272E2A]">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#1B5E37] dark:text-[#6FD898]">
              {EVENT_ORG}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#17181A] dark:text-[#F3F3EE]">
              {EVENT_NAME} · Official Results
            </h1>
            <p className="mt-1 text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
              {EVENT_EDITION} · {EVENT_DATE}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isPublic && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void fetchResults(true)}
              >
                Refresh
              </Button>
            )}
            <Link href="/" className={buttonClasses("ghost", "sm")}>
              Judging Portal
            </Link>
          </div>
        </div>

        {error && <Notice tone="danger" className="mt-6">{error}</Notice>}

        {loading ? (
          <div className="py-20 text-center text-sm text-[#8A8C8F] dark:text-[#7E8480]">
            Connecting…
          </div>
        ) : !isPublic || !leaderboard ? (
          <Card className="mt-8 px-6 py-16 text-center">
            <Badge>Standings Locked</Badge>
            <h2 className="mt-4 text-lg font-semibold text-[#17181A] dark:text-[#F2F2EE]">
              Final Results Not Yet Published
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#6B6D70] dark:text-[#9CA19D]">
              Standings will appear here automatically once published by the
              Organising Committee.
            </p>
            <p className="mt-6 font-mono text-xs tabular-nums text-[#8A8C8F] dark:text-[#7E8480]">
              {presentedCount} of {totalTeams} teams presented
            </p>
          </Card>
        ) : (
          <div className="mt-8 space-y-8">
            {topThree.length > 0 && (
              <section aria-label="Top 3 teams">
                <div className="grid gap-4 sm:grid-cols-3">
                  {topThree.map((entry) => {
                    const podium = PODIUM_BADGE[entry.rank] ?? {
                      label: `Rank #${entry.rank}`,
                      tone: "neutral" as const,
                    };
                    return (
                      <Card
                        key={entry.teamId}
                        className={`p-5 ${
                          entry.rank === 1
                            ? "border-[#D9A800]/60 bg-[#FFFDF7] dark:border-[#E9C53A]/45 dark:bg-[#231F12]"
                            : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={podium.tone}>{podium.label}</Badge>
                          <span className="font-mono text-xs tabular-nums text-[#8A8C8F] dark:text-[#7E8480]">
                            Team {entry.teamNumber}
                          </span>
                        </div>
                        <h2 className="mt-3 truncate text-base font-semibold text-[#17181A] dark:text-[#F2F2EE]">
                          {entry.teamName}
                        </h2>
                        <div className="mt-4 flex items-baseline justify-between gap-2 border-t border-[#EEECE6] pt-3 dark:border-[#262B28]">
                          <span className="font-mono text-2xl font-semibold tabular-nums text-[#1B5E37] dark:text-[#6FD898]">
                            {entry.totalScore}
                            <span className="text-xs font-normal text-[#8A8C8F] dark:text-[#7E8480]">
                              /{MAX_GRAND_TOTAL}
                            </span>
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#6B6D70] dark:text-[#9CA19D]">
                            OC {entry.ocScore}/{MAX_OC_TOTAL} · Peer{" "}
                            {entry.peerScore}/{MAX_PEER_TOTAL}
                          </span>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </section>
            )}

            <section aria-label="Full standings">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#17181A] dark:text-[#F2F2EE]">
                  Complete Standings
                </h2>
                <p className="text-xs text-[#6B6D70] dark:text-[#A5ABA6]">
                  250-Point Model · Organising Committee ({MAX_OC_TOTAL}) + Peer
                  Evaluation ({MAX_PEER_TOTAL})
                </p>
              </div>
              <LeaderboardTable entries={entries} />
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
