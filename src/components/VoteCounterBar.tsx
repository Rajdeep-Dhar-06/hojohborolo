"use client";

import type { ReactNode } from "react";
import { PEERS_PER_TEAM, TOTAL_ADMINS } from "@/config/event";
import type { VoteProgressDTO } from "@/types/event";

interface VoteCounterBarProps {
  progress?: VoteProgressDTO | null;
}

export function VoteCounterBar({ progress }: VoteCounterBarProps) {
  const peerCount = progress?.peerVotesCount ?? 0;
  const adminCount = progress?.adminVotesCount ?? 0;
  const totalExpected = PEERS_PER_TEAM + TOTAL_ADMINS;
  const pct = Math.min(
    100,
    Math.round(((peerCount + adminCount) / totalExpected) * 100)
  );

  return (
    <div>
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <Stat label="Peer Votes" value={peerCount} total={PEERS_PER_TEAM} />
        <Stat
          label={
            <>
              Committee<span className="hidden sm:inline"> Scores</span>
            </>
          }
          value={adminCount}
          total={TOTAL_ADMINS}
        />
        <div className="flex flex-col justify-between">
          <p className="text-xs text-[#6B6D70] dark:text-[#A5ABA6]">
            Completion
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#17181A] dark:text-[#F3F3EE]">
            {pct}%
          </p>
        </div>
      </div>
      <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-[#EEECE4] dark:bg-[#222925]">
        <div
          className="h-full bg-[#1B5E37] transition-[width] duration-300 dark:bg-[#39A165]"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  total,
}: {
  label: ReactNode;
  value: number;
  total: number;
}) {
  return (
    <div className="flex flex-col justify-between">
      <p className="text-xs text-[#6B6D70] dark:text-[#A5ABA6]">{label}</p>
      <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#17181A] dark:text-[#F3F3EE]">
        {value}
        <span className="text-[0.6em] font-normal text-[#A3A5A8] dark:text-[#6E7570]">
          /{total}
        </span>
      </p>
    </div>
  );
}
