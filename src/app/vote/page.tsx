"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { BrandHeader } from "@/components/BrandHeader";
import { CountdownDisplay } from "@/components/CountdownDisplay";
import { LeaderboardTable } from "@/components/LeaderboardTable";
import { VoteCounterBar } from "@/components/VoteCounterBar";
import { Badge, Button, Card, CardHeader, Notice, Tabs } from "@/components/ui";
import {
  DEFAULT_MISSED_PEER_SCORE,
  MAX_PEER_SCORE,
  MIN_SCORE,
  TOTAL_TEAMS,
} from "@/config/event";
import { useLiveEvent } from "@/hooks/useLiveEvent";
import type { LeaderboardResponse, UserSession } from "@/types/event";

type VoteTab = "podium" | "leaderboard";

const SUBMIT_COOLDOWN_MS = 3000;

const SCORE_OPTIONS = Array.from(
  { length: MAX_PEER_SCORE - MIN_SCORE + 1 },
  (_, idx) => MIN_SCORE + idx
);

export default function VotePage() {
  const router = useRouter();
  const [user, setUser] = useState<UserSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<VoteTab>("podium");

  const [selectedScore, setSelectedScore] = useState<number | null>(null);
  const [lastSyncedTargetId, setLastSyncedTargetId] = useState<string | null>(
    null
  );
  const [submittingVote, setSubmittingVote] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [voteFeedback, setVoteFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null
  );

  const {
    state,
    remainingMs,
    effectivePhase,
    connectionMode,
    loading,
    error,
    refresh,
  } = useLiveEvent();

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { user: UserSession | null }) => {
        if (!active) return;
        if (!data.user) {
          router.replace("/");
          return;
        }
        if (data.user.role === "admin") {
          router.replace("/admin");
          return;
        }
        setUser(data.user);
        setAuthChecked(true);
      })
      .catch(() => {
        if (active) router.replace("/");
      });
    return () => {
      active = false;
    };
  }, [router]);

  const currentTeam = useMemo(() => {
    if (!state?.stageState.currentTeamId) return null;
    return (
      state.teams.find((t) => t.id === state.stageState.currentTeamId) ?? null
    );
  }, [state]);

  const currentProgress = currentTeam
    ? state?.progressByTeam[currentTeam.id] ?? null
    : null;

  const isMyTeamOnPodium = Boolean(
    user?.teamId && currentTeam && user.teamId === currentTeam.id
  );

  useEffect(() => {
    const targetId = state?.stageState.currentTeamId ?? null;
    if (targetId !== lastSyncedTargetId) {
      setLastSyncedTargetId(targetId);
      setSelectedScore(
        state?.myVote && !state.myVote.isDefault ? state.myVote.score : null
      );
      setVoteFeedback(null);
      setCooldownUntil(0);
      setCooldownSec(0);
      return;
    }
    if (
      state?.myVote &&
      !state.myVote.isDefault &&
      state.myVote.targetTeamId === targetId &&
      selectedScore === null
    ) {
      setSelectedScore(state.myVote.score);
    }
  }, [
    state?.stageState.currentTeamId,
    state?.myVote,
    lastSyncedTargetId,
    selectedScore,
  ]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) {
      setCooldownSec(0);
      return;
    }
    const updateRemaining = () => {
      const remaining = cooldownUntil - Date.now();
      if (remaining <= 0) {
        setCooldownSec(0);
        return false;
      }
      setCooldownSec(Math.ceil(remaining / 1000));
      return true;
    };
    updateRemaining();
    const interval = window.setInterval(() => {
      if (!updateRemaining()) {
        window.clearInterval(interval);
      }
    }, 200);
    return () => {
      window.clearInterval(interval);
    };
  }, [cooldownUntil]);

  const fetchLeaderboard = useCallback(async (fresh = false) => {
    try {
      const res = await fetch(
        fresh ? "/api/leaderboard?fresh=1" : "/api/leaderboard",
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as LeaderboardResponse;
      setLeaderboard(data);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const leaderboardPublic = Boolean(state?.stageState.leaderboardPublic);
  const stageUpdatedAt = state?.stageState.updatedAt ?? "";

  useEffect(() => {
    if (leaderboardPublic) {
      void fetchLeaderboard();
    } else if (stageUpdatedAt) {
      setLeaderboard({
        public: false,
        entries: [],
        updatedAt: stageUpdatedAt,
      });
    }
  }, [leaderboardPublic, stageUpdatedAt, fetchLeaderboard]);

  async function handleVoteSubmit(scoreValue: number) {
    if (!currentTeam || submittingVote || Date.now() < cooldownUntil) return;
    setSubmittingVote(true);
    setVoteFeedback(null);

    try {
      const res = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetTeamId: currentTeam.id,
          score: scoreValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVoteFeedback({
          type: "error",
          text: data?.error || "Could not submit vote.",
        });
      } else {
        setSelectedScore(scoreValue);
        setCooldownUntil(Date.now() + SUBMIT_COOLDOWN_MS);
        setCooldownSec(Math.ceil(SUBMIT_COOLDOWN_MS / 1000));
        setVoteFeedback({
          type: "success",
          text: `Score of ${scoreValue}/${MAX_PEER_SCORE} saved. You can change it until voting closes.`,
        });
        await refresh({ fresh: true });
      }
    } catch {
      setVoteFeedback({
        type: "error",
        text: "Network error. Please submit again.",
      });
    } finally {
      setSubmittingVote(false);
    }
  }

  if (!authChecked || loading) {
    return (
      <div className="min-h-screen">
        <BrandHeader user={user} connectionMode={connectionMode} />
        <main className="mx-auto max-w-2xl px-4 py-20 text-center text-sm text-[#8A8C8F] dark:text-[#7E8480]">
          Loading…
        </main>
      </div>
    );
  }

  const myTeam = state?.teams.find((t) => t.id === user?.teamId) ?? null;
  const presentedCount =
    state?.teams.filter((t) => t.hasPresented).length ?? 0;
  const hasVotedForCurrent = Boolean(
    state?.myVote && currentTeam && state.myVote.targetTeamId === currentTeam.id
  );
  const isDefaultedVote = Boolean(
    hasVotedForCurrent && state?.myVote?.isDefault
  );
  const savedScore =
    state?.myVote &&
    !state.myVote.isDefault &&
    currentTeam &&
    state.myVote.targetTeamId === currentTeam.id
      ? state.myVote.score
      : null;
  const hasSubmittedScore = savedScore !== null;
  const isUnchangedSelection =
    hasSubmittedScore &&
    selectedScore === savedScore &&
    voteFeedback?.type !== "error";
  const isPublic = Boolean(state?.stageState.leaderboardPublic);

  return (
    <div className="min-h-screen">
      <BrandHeader user={user} connectionMode={connectionMode} />

      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#8A8C8F] dark:text-[#969D98]">
              {myTeam ? `Team ${myTeam.teamNumber} · Signed In` : "Signed In As"}
            </p>
            <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-[#17181A] dark:text-[#F3F3EE]">
              {myTeam ? myTeam.name : user?.displayName}
            </h1>
          </div>
          <p className="text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
            <span className="font-mono tabular-nums">{presentedCount}</span> of{" "}
            {state?.teams.length ?? TOTAL_TEAMS} Teams Presented
          </p>
        </div>

        <Tabs<VoteTab>
          className="mt-6"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: "podium", label: "Stage" },
            {
              id: "leaderboard",
              label: "Leaderboard",
              badge: isPublic ? <Badge tone="success">Published</Badge> : undefined,
            },
          ]}
        />

        <div className="mt-6 space-y-4">
          {error && <Notice tone="danger">{error}</Notice>}

          {activeTab === "podium" ? (
            !currentTeam || effectivePhase === "idle" ? (
              <Card className="px-6 py-14 text-center">
                <p className="text-sm font-medium text-[#17181A] dark:text-[#F3F3EE]">
                  Awaiting Next Presentation
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
                  This page updates automatically as soon as the next team
                  takes the stage.
                </p>
                <p className="mt-5 font-mono text-xs tabular-nums text-[#8A8C8F] dark:text-[#969D98]">
                  {presentedCount} of {state?.teams.length ?? TOTAL_TEAMS} Teams
                  Presented
                </p>
              </Card>
            ) : (
              <>
                <Card>
                  <div className="border-b border-[#EEECE4] px-5 py-4 dark:border-[#222925]">
                    <p className="text-xs text-[#8A8C8F] dark:text-[#969D98]">
                      On Stage · Team {currentTeam.teamNumber}
                    </p>
                    <h2 className="mt-0.5 text-lg font-semibold text-[#17181A] dark:text-[#F3F3EE]">
                      {currentTeam.name}
                    </h2>
                    {currentTeam.projectTitle &&
                      currentTeam.projectTitle !== "TBA" && (
                        <p className="mt-0.5 text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
                          {currentTeam.projectTitle}
                        </p>
                      )}
                  </div>
                  <div className="px-5 py-6">
                    <CountdownDisplay
                      phase={effectivePhase}
                      remainingMs={remainingMs}
                      totalDurationMs={state?.stageState.timerDurationMs ?? 0}
                      isPaused={Boolean(state?.stageState.isPaused)}
                      size="lg"
                      viewerRole="team"
                    />
                  </div>
                  <div className="border-t border-[#EEECE4] px-5 py-4 dark:border-[#222925]">
                    <VoteCounterBar progress={currentProgress} />
                  </div>
                </Card>

                {effectivePhase === "presenting" && (
                  <Notice
                    title={
                      remainingMs <= 0
                        ? "Presentation Time Elapsed"
                        : "Presentation In Progress"
                    }
                  >
                    {remainingMs <= 0
                      ? "Waiting for the Organising Committee to open the voting window."
                      : "Scoring will open once the Organising Committee opens the voting window."}
                  </Notice>
                )}

                {effectivePhase === "voting" && isMyTeamOnPodium && (
                  <Notice title="Your Team Is Presenting">
                    Teams cannot score their own project. Incoming peer and
                    committee counts are shown above.
                  </Notice>
                )}

                {effectivePhase === "voting" && !isMyTeamOnPodium && (
                  <Card>
                    <CardHeader
                      title={`Evaluate ${currentTeam.name}`}
                      description={
                        isDefaultedVote
                          ? `Default score of ${DEFAULT_MISSED_PEER_SCORE} applied on prior close · Select a score from 0 to 10 and submit to replace it`
                          : `Select a score from 0 to 10 · Unsubmitted scores default to ${DEFAULT_MISSED_PEER_SCORE}`
                      }
                      action={
                        submittingVote ? (
                          <Badge tone="neutral">Saving…</Badge>
                        ) : isDefaultedVote && state?.myVote ? (
                          <Badge tone="warning">
                            Default {state.myVote.score}
                          </Badge>
                        ) : hasVotedForCurrent && state?.myVote ? (
                          <Badge tone="success">
                            <Check className="h-3 w-3" />
                            Saved {state.myVote.score}
                          </Badge>
                        ) : undefined
                      }
                    />
                    <div className="space-y-4 px-5 py-5">
                      {state?.stageState.isPaused ? (
                        <Notice tone="danger">
                          Voting is paused by the Organising Committee.
                        </Notice>
                      ) : (
                        <>
                          <div
                            role="radiogroup"
                            aria-label="Score"
                            className="grid grid-cols-6 gap-1.5 sm:grid-cols-11"
                          >
                            {SCORE_OPTIONS.map((val) => {
                              const isPicked = selectedScore === val;
                              const isDefaultHint =
                                isDefaultedVote &&
                                selectedScore === null &&
                                val === DEFAULT_MISSED_PEER_SCORE;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  role="radio"
                                  aria-checked={isPicked}
                                  disabled={submittingVote}
                                  onClick={() => {
                                    setSelectedScore(val);
                                    setVoteFeedback(null);
                                  }}
                                  className={`h-12 rounded-md border font-mono text-base font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B5E37]/30 dark:focus-visible:ring-[#49B977]/40 ${
                                    isPicked
                                      ? "border-[#1B5E37] bg-[#1B5E37] text-white dark:border-[#257A49] dark:bg-[#257A49]"
                                      : isDefaultHint
                                      ? "border-dashed border-[#D9A800] bg-[#FFFDF7] text-[#7A5B00] hover:border-[#1B5E37] hover:bg-[#F3F8F5] hover:text-[#17181A] dark:border-[#E9C53A]/70 dark:bg-[#231F12] dark:text-[#F3CE5A] dark:hover:border-[#49B977] dark:hover:bg-[#183324]"
                                      : "border-[#DFDCD2] bg-white text-[#17181A] hover:border-[#1B5E37]/50 hover:bg-[#F3F8F5] dark:border-[#313A34] dark:bg-[#121614] dark:text-[#F3F3EE] dark:hover:border-[#49B977]/60 dark:hover:bg-[#183324]"
                                  }`}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>

                          <Button
                            variant="primary"
                            size="md"
                            className="w-full"
                            disabled={
                              submittingVote ||
                              selectedScore === null ||
                              cooldownSec > 0 ||
                              isUnchangedSelection
                            }
                            onClick={() => {
                              if (selectedScore !== null) {
                                void handleVoteSubmit(selectedScore);
                              }
                            }}
                          >
                            {submittingVote
                              ? hasSubmittedScore
                                ? "Updating Score…"
                                : "Submitting Score…"
                              : cooldownSec > 0
                              ? `${
                                  hasSubmittedScore
                                    ? "Update Score"
                                    : "Submit Score"
                                } (${cooldownSec}s)`
                              : selectedScore === null
                              ? "Select A Score To Submit"
                              : isUnchangedSelection
                              ? `Score Saved (${selectedScore}/${MAX_PEER_SCORE})`
                              : hasSubmittedScore
                              ? `Update Score To ${selectedScore}`
                              : `Submit Score Of ${selectedScore}`}
                          </Button>

                          {voteFeedback && (
                            <Notice
                              tone={
                                voteFeedback.type === "success"
                                  ? "success"
                                  : "danger"
                              }
                            >
                              {voteFeedback.text}
                            </Notice>
                          )}
                        </>
                      )}
                    </div>
                  </Card>
                )}

                {effectivePhase === "closed" && (
                  <Notice title={`Scoring Closed · ${currentTeam.name}`}>
                    {isMyTeamOnPodium
                      ? "Presentation complete. Please stand by for the next team announcement."
                      : isDefaultedVote && state?.myVote
                      ? `No score was submitted — default score of ${state.myVote.score}/${MAX_PEER_SCORE} was applied.`
                      : hasVotedForCurrent && state?.myVote
                      ? `Your score of ${state.myVote.score}/${MAX_PEER_SCORE} has been recorded.`
                      : "Voting is closed for this round."}
                  </Notice>
                )}
              </>
            )
          ) : !isPublic ? (
            <Card className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#17181A] dark:text-[#F3F3EE]">
                Standings Not Yet Published
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
                Official standings remain private to the Organising Committee
                until published. This tab updates automatically.
              </p>
            </Card>
          ) : (
            <>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#17181A] dark:text-[#F3F3EE]">
                    Official Standings
                  </h2>
                  <p className="text-[13px] text-[#6B6D70] dark:text-[#A5ABA6]">
                    Final Standings Out Of 250
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void fetchLeaderboard(true)}
                >
                  Refresh
                </Button>
              </div>
              <LeaderboardTable
                entries={leaderboard?.entries ?? []}
                highlightTeamId={user?.teamId}
                showBreakdown={false}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
