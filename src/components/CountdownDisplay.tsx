"use client";

import type { StagePhase } from "@/types/event";
import { StatusDot } from "@/components/ui";

interface CountdownDisplayProps {
  phase: StagePhase;
  remainingMs: number;
  totalDurationMs: number;
  isPaused: boolean;
  size?: "md" | "lg";
  viewerRole?: "admin" | "team";
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const PHASE_LABEL: Record<StagePhase, string> = {
  idle: "Standby",
  presenting: "Presenting",
  voting: "Voting open",
  closed: "Voting closed",
};

const TIMER_SIZE = {
  md: "text-5xl",
  lg: "text-6xl sm:text-7xl",
} as const;

export function CountdownDisplay({
  phase,
  remainingMs,
  totalDurationMs,
  isPaused,
  size = "md",
  viewerRole = "team",
}: CountdownDisplayProps) {
  const isRunning = phase === "presenting" || phase === "voting";
  const isOvertime = isRunning && !isPaused && remainingMs <= 0;
  const isUrgent =
    phase === "voting" && !isPaused && remainingMs <= 10_000;

  const pct =
    totalDurationMs > 0
      ? Math.min(100, Math.max(0, (remainingMs / totalDurationMs) * 100))
      : 0;

  const dotTone = isUrgent
    ? "danger"
    : phase === "presenting" && isOvertime
    ? "warning"
    : phase === "voting"
    ? "warning"
    : phase === "presenting"
    ? "success"
    : "neutral";

  const hintText =
    phase === "idle"
      ? "No team on stage"
      : phase === "closed"
      ? "Submissions locked"
      : phase === "presenting"
      ? isOvertime
        ? viewerRole === "admin"
          ? "Presentation time elapsed · open voting when ready"
          : "Presentation time elapsed · awaiting voting window"
        : "3-minute presentation"
      : isOvertime
      ? "00:00 · voting remains open until closed"
      : "45-second voting window";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <span className="inline-flex items-center gap-2 font-medium text-[#4A4C50] dark:text-[#C5CAC6]">
          <StatusDot tone={dotTone} pulse={isRunning && !isPaused} />
          {PHASE_LABEL[phase]}
          {isPaused && (
            <span className="text-[#B5491A] dark:text-[#F08C62]">
              · Paused
            </span>
          )}
        </span>
        <span className="text-[#8A8C8F] dark:text-[#9CA19D]">{hintText}</span>
      </div>

      <div
        className={`mt-3 font-mono font-semibold leading-none tracking-tight tabular-nums ${
          TIMER_SIZE[size]
        } ${
          isUrgent || (phase === "presenting" && isOvertime)
            ? "text-[#B5491A] dark:text-[#F08C62]"
            : isRunning
            ? "text-[#17181A] dark:text-[#F2F2EE]"
            : "text-[#C4C5C7] dark:text-[#454A47]"
        }`}
      >
        {isRunning ? formatClock(remainingMs) : "00:00"}
      </div>

      <div className="mt-5 h-1 w-full overflow-hidden rounded-full bg-[#EEECE6] dark:bg-[#2A2F2C]">
        <div
          className={`h-full transition-[width] duration-150 ease-linear ${
            isUrgent
              ? "bg-[#B5491A] dark:bg-[#E06B38]"
              : phase === "voting"
              ? "bg-[#D9A800] dark:bg-[#E9C53A]"
              : "bg-[#1B5E37] dark:bg-[#389E63]"
          }`}
          style={{ width: `${isRunning ? pct : 0}%` }}
        />
      </div>
    </div>
  );
}
