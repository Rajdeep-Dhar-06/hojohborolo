"use client";

import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  MAX_ADMIN_SCORE,
  MAX_GRAND_TOTAL,
  MAX_OC_TOTAL,
  MAX_PEER_SCORE,
  MAX_PEER_TOTAL,
  PEERS_PER_TEAM,
  TOTAL_ADMINS,
} from "@/config/event";
import type { DetailedVoteRow, LeaderboardEntry } from "@/types/event";
import { Badge, Card } from "@/components/ui";

interface LeaderboardTableProps {
  entries: LeaderboardEntry[];
  highlightTeamId?: string | null;
  detailedVotes?: DetailedVoteRow[];
}

const MEDAL_STYLES: Record<number, string> = {
  1: "bg-[#F3DE85] text-[#5C4600] dark:bg-[#4B3D12] dark:text-[#F6D54A]",
  2: "bg-[#E4E5E7] text-[#45474A] dark:bg-[#2F3331] dark:text-[#D3D6D4]",
  3: "bg-[#EBD3BC] text-[#6E4520] dark:bg-[#422D1D] dark:text-[#EBB98E]",
};

function RankMarker({ rank }: { rank: number }) {
  const medal = MEDAL_STYLES[rank];
  if (medal) {
    return (
      <span
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums ${medal}`}
      >
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-flex w-6 justify-center font-mono text-xs tabular-nums text-[#8A8C8F] dark:text-[#7E8480]">
      {rank}
    </span>
  );
}

export function LeaderboardTable({
  entries,
  highlightTeamId,
  detailedVotes,
}: LeaderboardTableProps) {
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const hasAudit = Boolean(detailedVotes);

  if (entries.length === 0) {
    return (
      <Card className="px-6 py-10 text-center text-sm text-[#6B6D70] dark:text-[#9CA19D]">
        No standings recorded yet.
      </Card>
    );
  }

  const votesByTarget = new Map<string, DetailedVoteRow[]>();
  for (const v of detailedVotes ?? []) {
    const list = votesByTarget.get(v.targetTeamId) ?? [];
    list.push(v);
    votesByTarget.set(v.targetTeamId, list);
  }

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[#E6E4DE] bg-[#FAFAF8] text-[11px] font-medium uppercase tracking-wider text-[#6B6D70] dark:border-[#2A2F2C] dark:bg-[#1E2220] dark:text-[#9CA19D]">
              <th className="w-16 px-5 py-2.5 font-medium">Rank</th>
              <th className="px-5 py-2.5 font-medium">Team</th>
              <th className="px-5 py-2.5 text-right font-medium">
                OC{" "}
                <span className="normal-case text-[#A3A5A8] dark:text-[#6E7370]">
                  /{MAX_OC_TOTAL}
                </span>
              </th>
              <th className="px-5 py-2.5 text-right font-medium">
                Peer{" "}
                <span className="normal-case text-[#A3A5A8] dark:text-[#6E7370]">
                  /{MAX_PEER_TOTAL}
                </span>
              </th>
              <th className="px-5 py-2.5 text-right font-medium">
                Total{" "}
                <span className="normal-case text-[#A3A5A8] dark:text-[#6E7370]">
                  /{MAX_GRAND_TOTAL}
                </span>
              </th>
              {hasAudit && <th className="w-12" aria-label="Details" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEECE6] dark:divide-[#262B28]">
            {entries.map((entry) => {
              const isMine = highlightTeamId === entry.teamId;
              const isExpanded = expandedTeamId === entry.teamId;
              const rowVotes = votesByTarget.get(entry.teamId) ?? [];

              return (
                <Fragment key={entry.teamId}>
                  <tr
                    className={
                      isMine
                        ? "bg-[#F3F8F5] dark:bg-[#14271C]"
                        : "bg-white dark:bg-[#191C1A]"
                    }
                  >
                    <td className="px-5 py-3">
                      <RankMarker rank={entry.rank} />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[#17181A] dark:text-[#F2F2EE]">
                          {entry.teamName}
                        </span>
                        {isMine && <Badge tone="success">Your team</Badge>}
                        {!entry.hasPresented && <Badge>Pending</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[#4A4C50] dark:text-[#C5CAC6]">
                      {entry.ocScore}
                      <span className="ml-1.5 text-xs text-[#A3A5A8] dark:text-[#6E7370]">
                        {entry.adminVotesCount}/{TOTAL_ADMINS}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[#4A4C50] dark:text-[#C5CAC6]">
                      {entry.peerScore}
                      <span className="ml-1.5 text-xs text-[#A3A5A8] dark:text-[#6E7370]">
                        {entry.peerVotesCount}/{PEERS_PER_TEAM}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-[#17181A] dark:text-[#F2F2EE]">
                      {entry.totalScore}
                    </td>
                    {hasAudit && (
                      <td className="pr-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTeamId(isExpanded ? null : entry.teamId)
                          }
                          aria-expanded={isExpanded}
                          aria-label={`Show individual scores for ${entry.teamName}`}
                          className="rounded-md p-1.5 text-[#8A8C8F] transition-colors hover:bg-[#F1F0EC] hover:text-[#17181A] dark:hover:bg-[#262B28] dark:hover:text-[#F2F2EE]"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                    )}
                  </tr>

                  {hasAudit && isExpanded && (
                    <tr>
                      <td
                        colSpan={6}
                        className="bg-[#FAFAF8] px-5 py-4 dark:bg-[#141715]"
                      >
                        {rowVotes.length === 0 ? (
                          <p className="text-[13px] text-[#8A8C8F] dark:text-[#7E8480]">
                            No individual evaluations recorded for this team yet.
                          </p>
                        ) : (
                          <div className="grid gap-x-10 sm:grid-cols-2">
                            {rowVotes.map((v) => (
                              <div
                                key={`${v.targetTeamId}-${v.voterEmail}`}
                                className="flex items-center justify-between gap-3 border-b border-dashed border-[#E6E4DE] py-1.5 text-[13px] dark:border-[#2A2F2C]"
                              >
                                <span className="min-w-0 truncate">
                                  <span className="text-[#17181A] dark:text-[#F2F2EE]">
                                    {v.voterLabel}
                                  </span>
                                  <span className="ml-2 text-xs text-[#8A8C8F] dark:text-[#7E8480]">
                                    {v.voterRole === "admin" ? "Judge" : "Peer"}
                                  </span>
                                  {v.isDefault && (
                                    <Badge tone="warning" className="ml-1.5">
                                      Default
                                    </Badge>
                                  )}
                                </span>
                                <span className="shrink-0 font-mono font-medium tabular-nums text-[#17181A] dark:text-[#F2F2EE]">
                                  {v.score}
                                  <span className="text-[#A3A5A8] dark:text-[#6E7370]">
                                    /
                                    {v.voterRole === "admin"
                                      ? MAX_ADMIN_SCORE
                                      : MAX_PEER_SCORE}
                                  </span>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
