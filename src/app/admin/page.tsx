"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import { BrandHeader } from "@/components/BrandHeader";
import { CountdownDisplay } from "@/components/CountdownDisplay";
import { LeaderboardTable } from "@/components/LeaderboardTable";
import { VoteCounterBar } from "@/components/VoteCounterBar";
import {
  Badge,
  Button,
  buttonClasses,
  Card,
  CardHeader,
  ConfirmDialog,
  Notice,
  Tabs,
} from "@/components/ui";
import {
  MAX_ADMIN_SCORE,
  MAX_GRAND_TOTAL,
  MAX_OC_TOTAL,
  MAX_PEER_SCORE,
  MAX_PEER_TOTAL,
  MIN_SCORE,
  TOTAL_TEAMS,
} from "@/config/event";
import { useLiveEvent } from "@/hooks/useLiveEvent";
import type {
  AdminAuditResponse,
  LeaderboardResponse,
  UserSession,
} from "@/types/event";

type AdminTab = "stage" | "leaderboard";

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  tone: "primary" | "danger";
  requireTypedText?: string;
  run: () => Promise<unknown>;
}

function ControlGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-[#8A8C8F] dark:text-[#969D98]">
        {label}
      </span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserSession | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>("stage");

  const [scoreTargetTeamId, setScoreTargetTeamId] = useState<string>("");
  const [ocScore, setOcScore] = useState<number>(20);
  const lastPodiumTeamIdRef = useRef<string | null>(null);
  const hydratedScoreTargetRef = useRef<string | null>(null);
  const hydratedSavedValueRef = useRef<number | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [ocSubmitting, setOcSubmitting] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null
  );
  const [copiedResultsLink, setCopiedResultsLink] = useState(false);

  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(
    null
  );
  const [audit, setAudit] = useState<AdminAuditResponse | null>(null);

  const {
    state,
    remainingMs,
    effectivePhase,
    connectionMode,
    loading,
    error,
    refresh,
    applyState,
  } = useLiveEvent();

  // Auth guard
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
        if (data.user.role !== "admin") {
          router.replace("/vote");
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

  // Auto-follow podium team when a new team takes the stage; otherwise default to first team
  useEffect(() => {
    const podiumId = state?.stageState.currentTeamId ?? null;
    if (podiumId && podiumId !== lastPodiumTeamIdRef.current) {
      lastPodiumTeamIdRef.current = podiumId;
      setScoreTargetTeamId(podiumId);
      return;
    }
    if (!podiumId) {
      lastPodiumTeamIdRef.current = null;
    }
    if (!scoreTargetTeamId && state?.teams.length) {
      setScoreTargetTeamId(state.teams[0].id);
    }
  }, [state?.stageState.currentTeamId, state?.teams, scoreTargetTeamId]);

  const adminFetchInFlightRef = useRef(false);
  const pendingFreshAdminRef = useRef(false);

  const fetchAdminData = useCallback(
    async (fresh = false) => {
      if (!authChecked) return;
      if (adminFetchInFlightRef.current) {
        if (fresh) pendingFreshAdminRef.current = true;
        return;
      }
      adminFetchInFlightRef.current = true;
      try {
        const suffix = fresh ? "?fresh=1" : "";
        const [lbRes, auditRes] = await Promise.all([
          fetch(`/api/leaderboard${suffix}`, { cache: "no-store" }),
          fetch(`/api/admin/audit${suffix}`, { cache: "no-store" }),
        ]);
        if (lbRes.ok) {
          setLeaderboard((await lbRes.json()) as LeaderboardResponse);
        }
        if (auditRes.ok) {
          setAudit((await auditRes.json()) as AdminAuditResponse);
        }
      } catch {
        // Ignore transient refresh failure
      } finally {
        adminFetchInFlightRef.current = false;
        if (pendingFreshAdminRef.current) {
          pendingFreshAdminRef.current = false;
          void fetchAdminData(true);
        }
      }
    },
    [authChecked]
  );

  const currentTeamId = state?.stageState.currentTeamId ?? null;
  const currentProgress = currentTeamId
    ? state?.progressByTeam[currentTeamId] ?? null
    : null;
  const peerVotesCount = currentProgress?.peerVotesCount ?? 0;
  const adminVotesCount = currentProgress?.adminVotesCount ?? 0;
  const progressUpdatedAt = currentProgress?.updatedAt ?? "";

  useEffect(() => {
    void fetchAdminData(true);
  }, [
    fetchAdminData,
    state?.stageState.updatedAt,
    currentTeamId,
    state?.stageState.phase,
    peerVotesCount,
    adminVotesCount,
    progressUpdatedAt,
    activeTab,
  ]);

  const dispatchStageAction = useCallback(
    async (
      payload: Record<string, unknown>,
      successText?: string
    ): Promise<boolean> => {
      setActionBusy(true);
      setBannerMsg(null);
      try {
        const res = await fetch("/api/admin/stage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setBannerMsg({
            type: "error",
            text: data?.error || "Stage action failed.",
          });
          await Promise.all([refresh({ fresh: true }), fetchAdminData(true)]);
          return false;
        }
        if (successText) {
          setBannerMsg({ type: "success", text: successText });
        }
        if (data?.state) {
          applyState(data.state);
        } else {
          await refresh({ fresh: true });
        }
        await fetchAdminData(true);
        return true;
      } catch {
        setBannerMsg({
          type: "error",
          text: "Network error updating stage.",
        });
        return false;
      } finally {
        setActionBusy(false);
      }
    },
    [refresh, applyState, fetchAdminData]
  );

  const currentTeam =
    state?.teams.find((t) => t.id === currentTeamId) ?? null;

  function requestPresent(teamId: string) {
    const team = state?.teams.find((t) => t.id === teamId);
    if (!team) return;

    const run = () =>
      dispatchStageAction(
        { action: "select_team", teamId },
        `${team.name} is on stage. The 3:00 timer has started.`
      );

    const roundInProgress =
      currentTeam &&
      currentTeam.id !== teamId &&
      (effectivePhase === "presenting" || effectivePhase === "voting");

    if (roundInProgress) {
      setPendingConfirm({
        title: "Replace Team On Stage?",
        description: `${currentTeam.name} is still ${
          effectivePhase === "voting"
            ? "in its voting window (unsubmitted peer votes will default to 5)"
            : "presenting"
        }. Starting ${team.name} now ends that round.`,
        confirmLabel: `Start ${team.name}`,
        tone: "danger",
        run,
      });
      return;
    }

    if (team.hasPresented) {
      setPendingConfirm({
        title: `Put ${team.name} On Stage Again?`,
        description:
          "This team has already presented. A new 3-minute timer will start. Existing scores are kept and can be updated if voting reopens.",
        confirmLabel: "Start Presentation",
        tone: "primary",
        run,
      });
      return;
    }

    void run();
  }

  function requestToggleLeaderboard() {
    if (!state) return;
    const nextPublic = !state.stageState.leaderboardPublic;
    const run = () =>
      dispatchStageAction(
        { action: "toggle_leaderboard", isPublic: nextPublic },
        nextPublic
          ? "Leaderboard published to all teams and the public results page."
          : "Leaderboard hidden. Only admins can see it."
      );
    if (nextPublic) {
      setPendingConfirm({
        title: "Publish Leaderboard?",
        description:
          "All teams and the public results page will immediately show the current standings. You can hide it again later.",
        confirmLabel: "Publish",
        tone: "primary",
        run,
      });
      return;
    }
    void run();
  }

  function requestResetAll() {
    setPendingConfirm({
      title: "Reset All Scores And Stage State?",
      description:
        "A recovery backup snapshot of all existing scores is saved automatically in MongoDB (vote_archives) before clearing live votes, resetting all 20 teams to Pending, hiding the leaderboard, and clearing the stage. Team accounts and logins are kept.",
      confirmLabel: "Reset All Scores",
      tone: "danger",
      requireTypedText: "RESET",
      run: async () => {
        const ok = await dispatchStageAction(
          { action: "reset_all" },
          "Scores archived to vote_archives and live stage reset."
        );
        if (ok) {
          hydratedSavedValueRef.current = null;
          setOcScore(20);
        }
      },
    });
  }

  async function handleSubmitOcScore() {
    if (!scoreTargetTeamId) return;
    const targetTeam = state?.teams.find((t) => t.id === scoreTargetTeamId);
    setOcSubmitting(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetTeamId: scoreTargetTeamId,
          score: ocScore,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerMsg({
          type: "error",
          text: data?.error || "Could not submit score.",
        });
      } else {
        setBannerMsg({
          type: "success",
          text: `Your score of ${ocScore}/${MAX_ADMIN_SCORE}${
            targetTeam ? ` for ${targetTeam.name}` : ""
          } was saved.`,
        });
        await Promise.all([refresh({ fresh: true }), fetchAdminData(true)]);
      }
    } catch {
      setBannerMsg({
        type: "error",
        text: "Network error submitting score.",
      });
    } finally {
      setOcSubmitting(false);
    }
  }

  const myAdminScoreByTeam = new Map<string, number>();
  if (user && audit) {
    const myEmail = user.email.toLowerCase();
    for (const row of audit.detailedVotes) {
      if (row.voterRole === "admin" && row.voterEmail.toLowerCase() === myEmail) {
        myAdminScoreByTeam.set(row.targetTeamId, row.score);
      }
    }
  }
  if (state?.myVote) {
    myAdminScoreByTeam.set(state.myVote.targetTeamId, state.myVote.score);
  }

  const savedScoreForTarget = scoreTargetTeamId
    ? myAdminScoreByTeam.get(scoreTargetTeamId) ?? null
    : null;

  useEffect(() => {
    if (!scoreTargetTeamId) return;
    if (hydratedScoreTargetRef.current !== scoreTargetTeamId) {
      hydratedScoreTargetRef.current = scoreTargetTeamId;
      hydratedSavedValueRef.current = savedScoreForTarget;
      setOcScore(savedScoreForTarget ?? 20);
      return;
    }
    if (
      hydratedSavedValueRef.current === null &&
      savedScoreForTarget !== null
    ) {
      hydratedSavedValueRef.current = savedScoreForTarget;
      setOcScore(savedScoreForTarget);
    }
  }, [scoreTargetTeamId, savedScoreForTarget]);

  if (!authChecked || loading) {
    return (
      <div className="min-h-screen">
        <BrandHeader user={user} connectionMode={connectionMode} />
        <main className="mx-auto max-w-6xl px-4 py-20 text-center text-sm text-[#8A8C8F] dark:text-[#7E8480]">
          Loading…
        </main>
      </div>
    );
  }

  const stage = state?.stageState;
  const isPublic = Boolean(stage?.leaderboardPublic);
  const timerActive =
    effectivePhase === "presenting" || effectivePhase === "voting";
  const presentedCount =
    state?.teams.filter((t) => t.hasPresented).length ?? 0;
  const hasSavedOcScore = savedScoreForTarget !== null;

  const liveOcSum =
    audit?.adminChecklist.reduce((acc, a) => acc + (a.score ?? 0), 0) ?? 0;
  const livePeerSum =
    audit?.teamChecklist.reduce((acc, item) => acc + (item.score ?? 0), 0) ?? 0;
  const liveTotalSum = liveOcSum + livePeerSum;

  return (
    <div className="min-h-screen">
      <BrandHeader user={user} connectionMode={connectionMode} />

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6">
        {/* Page header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#17181A] dark:text-[#F3F3EE]">
              Judging Console
            </h1>
            <p className="mt-0.5 text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
              <span className="font-mono tabular-nums">{presentedCount}</span> of{" "}
              {state?.teams.length ?? TOTAL_TEAMS} Teams Presented
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isPublic ? "warning" : "neutral"}>
              Leaderboard {isPublic ? "Public" : "Private"}
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              disabled={actionBusy}
              onClick={requestToggleLeaderboard}
            >
              {isPublic ? "Hide Leaderboard" : "Publish Leaderboard"}
            </Button>
            <Link
              href="/results"
              target="_blank"
              className={buttonClasses("secondary", "sm")}
            >
              Results Page
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const url = `${window.location.origin}/results`;
                void navigator.clipboard?.writeText(url).then(() => {
                  setCopiedResultsLink(true);
                  setTimeout(() => setCopiedResultsLink(false), 2000);
                });
              }}
            >
              {copiedResultsLink ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Results Link
                </>
              )}
            </Button>
            <a
              href="/api/admin/export"
              className={buttonClasses("secondary", "sm")}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
            <span
              aria-hidden="true"
              className="hidden h-5 w-px bg-[#E5E2D9] dark:bg-[#272E2A] sm:inline-block"
            />
            <Button
              size="sm"
              variant="dangerOutline"
              disabled={actionBusy}
              onClick={requestResetAll}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset All
            </Button>
          </div>
        </div>

        <Tabs<AdminTab>
          className="mt-6"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: "stage", label: "Stage" },
            { id: "leaderboard", label: "Leaderboard" },
          ]}
        />

        {(error || bannerMsg) && (
          <Notice
            className="mt-6"
            tone={error || bannerMsg?.type === "error" ? "danger" : "success"}
          >
            {error || bannerMsg?.text}
          </Notice>
        )}

        {activeTab === "stage" ? (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            {/* Main column */}
            <div className="space-y-6 lg:col-span-7">
              <Card>
                <div className="border-b border-[#EEECE4] px-5 py-4 dark:border-[#222925]">
                  <p className="text-xs text-[#8A8C8F] dark:text-[#969D98]">
                    On Stage
                    {currentTeam ? ` · Team ${currentTeam.teamNumber}` : ""}
                  </p>
                  <h2 className="mt-0.5 truncate text-lg font-semibold text-[#17181A] dark:text-[#F3F3EE]">
                    {currentTeam ? currentTeam.name : "No Team On Stage"}
                  </h2>
                  {currentTeam?.projectTitle &&
                    currentTeam.projectTitle !== "TBA" && (
                      <p className="mt-0.5 truncate text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
                        {currentTeam.projectTitle}
                      </p>
                    )}
                </div>

                <div className="px-5 py-6">
                  <CountdownDisplay
                    phase={effectivePhase}
                    remainingMs={remainingMs}
                    totalDurationMs={stage?.timerDurationMs ?? 0}
                    isPaused={Boolean(stage?.isPaused)}
                    viewerRole="admin"
                  />
                </div>

                <div className="border-t border-[#EEECE4] px-5 py-4 dark:border-[#222925]">
                  <VoteCounterBar progress={currentProgress} />
                </div>

                <div className="flex flex-wrap gap-x-8 gap-y-4 border-t border-[#EEECE4] bg-[#FAF9F5] px-5 py-4 dark:border-[#222925] dark:bg-[#121614]">
                  <ControlGroup label="Timer">
                    {stage?.isPaused ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={actionBusy || !timerActive}
                        onClick={() =>
                          void dispatchStageAction({ action: "resume" })
                        }
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={actionBusy || !timerActive}
                        onClick={() =>
                          void dispatchStageAction({ action: "pause" })
                        }
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={actionBusy || !timerActive}
                      onClick={() =>
                        void dispatchStageAction({ action: "reset_timer" })
                      }
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </Button>
                  </ControlGroup>

                  <ControlGroup label="Voting">
                    {effectivePhase === "closed" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={actionBusy || !currentTeamId}
                        onClick={() =>
                          void dispatchStageAction(
                            { action: "reopen_voting" },
                            "Voting reopened for 60 seconds."
                          )
                        }
                      >
                        Reopen (60s)
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={
                          effectivePhase === "presenting"
                            ? "primary"
                            : "secondary"
                        }
                        disabled={
                          actionBusy ||
                          !currentTeamId ||
                          effectivePhase === "voting"
                        }
                        onClick={() =>
                          void dispatchStageAction(
                            { action: "start_voting" },
                            "Voting is open for 60 seconds."
                          )
                        }
                      >
                        Open Voting
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={actionBusy || effectivePhase !== "voting"}
                      title="Closes voting and assigns default score 5 to teams that did not vote"
                      onClick={() =>
                        void dispatchStageAction(
                          { action: "force_close" },
                          "Voting closed. Any missed peer votes defaulted to 5."
                        )
                      }
                    >
                      Close Voting
                    </Button>
                  </ControlGroup>

                  <ControlGroup label="Stage">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={actionBusy || !currentTeamId}
                      onClick={() =>
                        void dispatchStageAction(
                          { action: "clear_podium" },
                          "Stage cleared."
                        )
                      }
                    >
                      Clear Stage
                    </Button>
                  </ControlGroup>
                </div>
              </Card>

              {/* Team queue */}
              <Card>
                <CardHeader
                  title="Team Queue"
                  description="Start a team's 3-minute presentation."
                />
                <ul className="divide-y divide-[#EEECE4] dark:divide-[#222925]">
                  {state?.teams.map((team) => {
                    const isCurrent = team.id === currentTeamId;
                    return (
                      <li
                        key={team.id}
                        className={`flex items-center gap-4 px-5 py-2.5 ${
                          isCurrent ? "bg-[#FAF9F5] dark:bg-[#1C221E]" : ""
                        }`}
                      >
                        <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-[#A3A5A8] dark:text-[#6E7570]">
                          {String(team.teamNumber).padStart(2, "0")}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm text-[#17181A] dark:text-[#F3F3EE]">
                          {team.name}
                        </span>
                        {isCurrent ? (
                          <Badge tone="dark">On Stage</Badge>
                        ) : team.hasPresented ? (
                          <Badge tone="success">Presented</Badge>
                        ) : (
                          <Badge>Pending</Badge>
                        )}
                        <Button
                          size="sm"
                          variant={
                            team.hasPresented || isCurrent
                              ? "ghost"
                              : "secondary"
                          }
                          disabled={actionBusy || isCurrent}
                          onClick={() => requestPresent(team.id)}
                          className="w-[92px]"
                        >
                          {team.hasPresented ? "Again" : "Present"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>

            {/* Side column: OC Score + Live Per-Team Scores Feed */}
            <div className="space-y-6 lg:col-span-5">
              <Card>
                <CardHeader
                  title="Committee Evaluation"
                  description={`Organising Committee · ${MIN_SCORE}–${MAX_ADMIN_SCORE} · Editable Anytime`}
                  action={
                    hasSavedOcScore && savedScoreForTarget !== null ? (
                      <Badge tone="success">
                        <Check className="h-3 w-3" />
                        Saved {savedScoreForTarget}
                      </Badge>
                    ) : undefined
                  }
                />
                <div className="space-y-5 px-5 py-5">
                  <div>
                    <label
                      htmlFor="oc-score-team"
                      className="block text-xs font-medium text-[#8A8C8F] dark:text-[#969D98]"
                    >
                      Team To Score
                    </label>
                    <select
                      id="oc-score-team"
                      value={scoreTargetTeamId}
                      onChange={(e) => setScoreTargetTeamId(e.target.value)}
                      className="mt-1.5 h-9 w-full rounded-md border border-[#DCDAD1] bg-white px-2.5 text-sm text-[#17181A] outline-none transition focus:border-[#1B5E37] focus:ring-2 focus:ring-[#1B5E37]/15 dark:border-[#313A34] dark:bg-[#121614] dark:text-[#F3F3EE] dark:focus:border-[#49B977] dark:focus:ring-[#49B977]/20"
                    >
                      {state?.teams.map((t) => {
                        const saved = myAdminScoreByTeam.get(t.id);
                        return (
                          <option
                            key={t.id}
                            value={t.id}
                            className="bg-white text-[#17181A] dark:bg-[#161B18] dark:text-[#F3F3EE]"
                          >
                            {String(t.teamNumber).padStart(2, "0")} · {t.name}
                            {t.id === currentTeamId ? " (On Stage)" : ""}
                            {saved !== undefined
                              ? ` — ${saved}/${MAX_ADMIN_SCORE}`
                              : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <Button
                      variant="secondary"
                      aria-label="Decrease score"
                      onClick={() =>
                        setOcScore((v) => Math.max(MIN_SCORE, v - 1))
                      }
                      className="w-10 px-0"
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <div className="flex items-baseline gap-1">
                      <input
                        type="number"
                        aria-label="Score"
                        min={MIN_SCORE}
                        max={MAX_ADMIN_SCORE}
                        value={ocScore}
                        onChange={(e) => {
                          const n = Math.trunc(Number(e.target.value));
                          if (!Number.isNaN(n)) {
                            setOcScore(
                              Math.min(MAX_ADMIN_SCORE, Math.max(MIN_SCORE, n))
                            );
                          }
                        }}
                        className="w-20 bg-transparent text-right font-mono text-4xl font-semibold tabular-nums text-[#17181A] outline-none dark:text-[#F2F2EE]"
                      />
                      <span className="font-mono text-lg text-[#A3A5A8] dark:text-[#6E7370]">
                        /{MAX_ADMIN_SCORE}
                      </span>
                    </div>
                    <Button
                      variant="secondary"
                      aria-label="Increase score"
                      onClick={() =>
                        setOcScore((v) => Math.min(MAX_ADMIN_SCORE, v + 1))
                      }
                      className="w-10 px-0"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <div>
                    <input
                      type="range"
                      aria-label="Score slider"
                      min={MIN_SCORE}
                      max={MAX_ADMIN_SCORE}
                      step={1}
                      value={ocScore}
                      onChange={(e) => setOcScore(Number(e.target.value))}
                      className="w-full"
                    />
                    <div className="mt-1 flex justify-between font-mono text-[11px] text-[#A3A5A8] dark:text-[#6E7370]">
                      <span>0</span>
                      <span>15</span>
                      <span>30</span>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={ocSubmitting || !scoreTargetTeamId}
                    onClick={() => void handleSubmitOcScore()}
                  >
                    {ocSubmitting
                      ? "Saving…"
                      : hasSavedOcScore
                      ? `Update Score To ${ocScore}`
                      : `Submit Score Of ${ocScore}`}
                  </Button>
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Live Submissions"
                  description={
                    currentTeam
                      ? `Incoming Evaluations For ${currentTeam.name}`
                      : "No Team On Stage"
                  }
                  action={
                    currentTeam ? (
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#1B5E37] dark:text-[#6FD898]">
                        {liveTotalSum}/{MAX_GRAND_TOTAL}
                      </span>
                    ) : undefined
                  }
                />
                {!currentTeamId || !audit ? (
                  <p className="px-5 py-5 text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
                    Select a team to view incoming committee and peer
                    evaluations in real time.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EEECE4] dark:divide-[#222925]">
                    <div className="grid grid-cols-3 divide-x divide-[#EEECE4] bg-[#FAF9F5] dark:divide-[#222925] dark:bg-[#121614]">
                      <div className="px-5 py-3">
                        <p className="text-xs text-[#6B6D70] dark:text-[#A5ABA6]">
                          OC
                        </p>
                        <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#17181A] dark:text-[#F3F3EE]">
                          {liveOcSum}
                          <span className="text-xs font-normal text-[#A3A5A8] dark:text-[#6E7570]">
                            /{MAX_OC_TOTAL}
                          </span>
                        </p>
                      </div>
                      <div className="px-5 py-3">
                        <p className="text-xs text-[#6B6D70] dark:text-[#A5ABA6]">
                          Peer
                        </p>
                        <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#17181A] dark:text-[#F3F3EE]">
                          {livePeerSum}
                          <span className="text-xs font-normal text-[#A3A5A8] dark:text-[#6E7570]">
                            /{MAX_PEER_TOTAL}
                          </span>
                        </p>
                      </div>
                      <div className="px-5 py-3">
                        <p className="text-xs text-[#6B6D70] dark:text-[#A5ABA6]">
                          Total
                        </p>
                        <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#1B5E37] dark:text-[#6FD898]">
                          {liveTotalSum}
                          <span className="text-xs font-normal text-[#A3A5A8] dark:text-[#6E7570]">
                            /{MAX_GRAND_TOTAL}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between border-b border-[#EEECE4] bg-[#FAF9F5]/60 px-5 py-2 text-xs font-medium text-[#8A8C8F] dark:border-[#222925] dark:bg-[#121614]/60 dark:text-[#969D98]">
                        <span>Judges</span>
                        <span>0–{MAX_ADMIN_SCORE} Each</span>
                      </div>
                      <ul className="divide-y divide-[#EEECE4] dark:divide-[#222925]">
                        {audit.adminChecklist.map((a) => (
                          <li
                            key={a.email}
                            className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"
                          >
                            <span className="truncate text-[#17181A] dark:text-[#F3F3EE]">
                              {a.displayName}
                            </span>
                            {a.status === "voted" ? (
                              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#1B5E37] dark:text-[#6FD898]">
                                {a.score}/{MAX_ADMIN_SCORE}
                              </span>
                            ) : (
                              <Badge>Pending</Badge>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="flex items-center justify-between border-b border-[#EEECE4] bg-[#FAF9F5]/60 px-5 py-2 text-xs font-medium text-[#8A8C8F] dark:border-[#222925] dark:bg-[#121614]/60 dark:text-[#969D98]">
                        <span>Peer Teams</span>
                        <span>0–{MAX_PEER_SCORE} · Missed = 5</span>
                      </div>
                      <ul className="divide-y divide-[#EEECE4] dark:divide-[#222925]">
                        {audit.teamChecklist.map((item) => (
                          <li
                            key={item.teamId}
                            className={`flex items-center gap-3 px-5 py-2.5 ${
                              item.status === "presenting"
                                ? "bg-[#FAF9F5] dark:bg-[#1C221E]"
                                : ""
                            }`}
                          >
                            <span className="w-6 shrink-0 font-mono text-xs tabular-nums text-[#A3A5A8] dark:text-[#6E7570]">
                              {String(item.teamNumber).padStart(2, "0")}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm text-[#17181A] dark:text-[#F3F3EE]">
                              {item.teamName}
                            </span>
                            {item.status === "presenting" ? (
                              <Badge tone="dark">On Stage</Badge>
                            ) : item.status === "voted" &&
                              item.score !== null ? (
                              <span className="flex shrink-0 items-center gap-2">
                                {item.isDefault && (
                                  <Badge tone="warning">Default</Badge>
                                )}
                                <span
                                  className={`font-mono text-sm font-semibold tabular-nums ${
                                    item.isDefault
                                      ? "text-[#7A5B00] dark:text-[#F3CE5A]"
                                      : "text-[#1B5E37] dark:text-[#6FD898]"
                                  }`}
                                >
                                  {item.score}/{MAX_PEER_SCORE}
                                </span>
                              </span>
                            ) : (
                              <Badge>Pending</Badge>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#17181A] dark:text-[#F3F3EE]">
                Current Standings
              </h2>
              <p className="text-[13px] text-[#6B6D70] dark:text-[#A5ABA6]">
                Expand any row to review individual committee and peer
                evaluations. Visible to administrators only.
              </p>
            </div>
            <LeaderboardTable
              entries={leaderboard?.entries ?? []}
              detailedVotes={audit?.detailedVotes ?? []}
            />
          </div>
        )}
      </main>

      <ConfirmDialog
        open={pendingConfirm !== null}
        title={pendingConfirm?.title ?? ""}
        description={pendingConfirm?.description}
        confirmLabel={pendingConfirm?.confirmLabel}
        tone={pendingConfirm?.tone}
        requireTypedText={pendingConfirm?.requireTypedText}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const next = pendingConfirm;
          setPendingConfirm(null);
          if (next) void next.run();
        }}
      />
    </div>
  );
}
