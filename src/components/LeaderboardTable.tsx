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
  showBreakdown?: boolean;
}

const MEDAL_STYLES: Record<number, string> = {
  1: "bg-[#F3DE85] text-[#5C4600] dark:bg-[#4B3D12] dark:text-[#F6D54A]",
  2: "bg-[#E4E5E7] text-[#45474A] dark:bg-[#2F3733] dark:text-[#D3D8D4]",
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
    <span className="inline-flex w-6 justify-center font-mono text-xs tabular-nums text-[#8A8C8F] dark:text-[#868E88]">
      {rank}
    </span>
  );
}

export function LeaderboardTable({
  entries,
  highlightTeamId,
  detailedVotes,
  showBreakdown = true,
}: LeaderboardTableProps) {
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const hasAudit = Boolean(detailedVotes) && showBreakdown;

  if (entries.length === 0) {
    return (
      <Card className="px-6 py-10 text-center text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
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
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[#E5E2D9] bg-[#FAF9F5] text-xs font-medium text-[#6B6D70] dark:border-[#272E2A] dark:bg-[#1C221E] dark:text-[#A5ABA6]">
              <th className="w-11 px-3 py-2.5 font-medium sm:w-16 sm:px-5">
                Rank
              </th>
              <th className="px-3 py-2.5 font-medium sm:px-5">Team</th>
              {showBreakdown && (
                <>
                  <th className="hidden px-5 py-2.5 text-right font-medium sm:table-cell">
                    OC{" "}
                    <span className="text-[#A3A5A8] dark:text-[#6E7570]">
                      /{MAX_OC_TOTAL}
                    </span>
                  </th>
                  <th className="hidden px-5 py-2.5 text-right font-medium sm:table-cell">
                    Peer{" "}
                    <span className="text-[#A3A5A8] dark:text-[#6E7570]">
                      /{MAX_PEER_TOTAL}
                    </span>
                  </th>
                </>
              )}
              <th className="whitespace-nowrap px-3 py-2.5 text-right font-medium sm:px-5">
                {showBreakdown ? (
                  <>
                    Total{" "}
                    <span className="text-[#A3A5A8] dark:text-[#6E7570]">
                      /{MAX_GRAND_TOTAL}
                    </span>
                  </>
                ) : (
                  "Score"
                )}
              </th>
              {hasAudit && <th className="w-10 sm:w-12" aria-label="Details" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEECE4] dark:divide-[#222925]">
            {entries.map((entry) => {
              const isMine = highlightTeamId === entry.teamId;
              const isExpanded = expandedTeamId === entry.teamId;
              const rowVotes = votesByTarget.get(entry.teamId) ?? [];

              return (
                <Fragment key={entry.teamId}>
                  <tr
                    className={
                      isMine
                        ? "bg-[#F3F8F5] dark:bg-[#13261B]"
                        : "bg-white dark:bg-[#161B18]"
                    }
                  >
                    <td className="px-3 py-2.5 align-top sm:px-5 sm:py-3 sm:align-middle">
                      <RankMarker rank={entry.rank} />
                    </td>
                    <td className="px-3 py-2.5 sm:px-5 sm:py-3">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="font-medium text-[#17181A] dark:text-[#F3F3EE]">
                          {entry.teamName}
                        </span>
                        {isMine && <Badge tone="success">Your Team</Badge>}
                        {!entry.hasPresented && <Badge>Pending</Badge>}
                      </div>
                      {showBreakdown && (
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#8A8C8F] dark:text-[#868E88] sm:hidden">
                          OC {entry.ocScore}/{MAX_OC_TOTAL} · Peer{" "}
                          {entry.peerScore}/{MAX_PEER_TOTAL}
                        </p>
                      )}
                    </td>
                    {showBreakdown && (
                      <>
                        <td className="hidden px-5 py-3 text-right font-mono tabular-nums text-[#4A4C50] dark:text-[#C8CEC9] sm:table-cell">
                          {entry.ocScore}
                          <span className="ml-1.5 text-xs text-[#A3A5A8] dark:text-[#6E7570]">
                            {entry.adminVotesCount}/{TOTAL_ADMINS}
                          </span>
                        </td>
                        <td className="hidden px-5 py-3 text-right font-mono tabular-nums text-[#4A4C50] dark:text-[#C8CEC9] sm:table-cell">
                          {entry.peerScore}
                          <span className="ml-1.5 text-xs text-[#A3A5A8] dark:text-[#6E7570]">
                            {entry.peerVotesCount}/{PEERS_PER_TEAM}
                          </span>
                        </td>
                      </>
                    )}
                    <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#17181A] dark:text-[#F3F3EE] sm:px-5 sm:py-3">
                      {entry.totalScore}
                    </td>
                    {hasAudit && (
                      <td className="pr-2 text-right sm:pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTeamId(isExpanded ? null : entry.teamId)
                          }
                          aria-expanded={isExpanded}
                          aria-label={`Show Individual Scores For ${entry.teamName}`}
                          className="rounded-md p-1.5 text-[#8A8C8F] transition-colors hover:bg-[#F1EFE9] hover:text-[#17181A] dark:text-[#868E88] dark:hover:bg-[#222925] dark:hover:text-[#F3F3EE]"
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
                        className="bg-[#FAF9F5] px-3 py-3 dark:bg-[#121614] sm:px-5 sm:py-4"
                      >
                        {rowVotes.length === 0 ? (
                          <p className="text-[13px] text-[#8A8C8F] dark:text-[#868E88]">
                            No individual evaluations recorded for this team yet.
                          </p>
                        ) : (
                          <div className="grid gap-x-10 sm:grid-cols-2">
                            {rowVotes.map((v) => (
                              <div
                                key={`${v.targetTeamId}-${v.voterEmail}`}
                                className="flex items-center justify-between gap-3 border-b border-dashed border-[#E5E2D9] py-1.5 text-[13px] dark:border-[#272E2A]"
                              >
                                <span className="min-w-0 truncate">
                                  <span className="text-[#17181A] dark:text-[#F3F3EE]">
                                    {v.voterLabel}
                                  </span>
                                  <span className="ml-2 text-xs text-[#8A8C8F] dark:text-[#868E88]">
                                    {v.voterRole === "admin" ? "Judge" : "Peer"}
                                  </span>
                                  {v.isDefault && (
                                    <Badge tone="warning" className="ml-1.5">
                                      Default
                                    </Badge>
                                  )}
                                </span>
                                <span className="shrink-0 font-mono font-medium tabular-nums text-[#17181A] dark:text-[#F3F3EE]">
                                  {v.score}
                                  <span className="text-[#A3A5A8] dark:text-[#6E7570]">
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
