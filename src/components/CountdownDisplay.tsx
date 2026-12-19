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
  voting: "Voting Open",
  closed: "Voting Closed",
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
  const isUrgent = phase === "voting" && !isPaused && remainingMs <= 10_000;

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
      ? "No Team On Stage"
      : phase === "closed"
      ? "Submissions Locked"
      : phase === "presenting"
      ? isOvertime
        ? viewerRole === "admin"
          ? "Presentation Time Elapsed · Open Voting When Ready"
          : "Presentation Time Elapsed · Awaiting Voting Window"
        : "3-Minute Presentation"
      : isOvertime
      ? "00:00 · Voting Remains Open Until Closed"
      : "60-Second Voting Window";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <span className="inline-flex items-center gap-2 font-medium text-[#4A4C50] dark:text-[#C8CEC9]">
          <StatusDot tone={dotTone} pulse={isRunning && !isPaused} />
          {PHASE_LABEL[phase]}
          {isPaused && (
            <span className="text-[#B5491A] dark:text-[#F29168]">
              · Paused
            </span>
          )}
        </span>
        <span className="text-[#8A8C8F] dark:text-[#A5ABA6]">{hintText}</span>
      </div>

      <div
        className={`mt-3 font-mono font-semibold leading-none tracking-tight tabular-nums ${
          TIMER_SIZE[size]
        } ${
          isUrgent || (phase === "presenting" && isOvertime)
            ? "text-[#B5491A] dark:text-[#F29168]"
            : isRunning
            ? "text-[#17181A] dark:text-[#F3F3EE]"
            : "text-[#C4C5C7] dark:text-[#444E48]"
        }`}
      >
        {isRunning ? formatClock(remainingMs) : "00:00"}
      </div>

      <div className="mt-5 h-1 w-full overflow-hidden rounded-full bg-[#EEECE4] dark:bg-[#222925]">
        <div
          className={`h-full transition-[width] duration-150 ease-linear ${
            isUrgent
              ? "bg-[#B5491A] dark:bg-[#E06B38]"
              : phase === "voting"
              ? "bg-[#D9A800] dark:bg-[#E9C53A]"
              : "bg-[#1B5E37] dark:bg-[#39A165]"
          }`}
          style={{ width: `${isRunning ? pct : 0}%` }}
        />
      </div>
    </div>
  );
}
