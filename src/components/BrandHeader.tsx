"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { EVENT_EDITION, EVENT_NAME } from "@/config/event";
import type { ConnectionMode } from "@/hooks/useLiveEvent";
import type { UserSession } from "@/types/event";
import { Button, StatusDot } from "@/components/ui";

interface BrandHeaderProps {
  user?: UserSession | null;
  connectionMode?: ConnectionMode;
  showStageLink?: boolean;
}

const CONNECTION_LABEL: Record<ConnectionMode, string> = {
  polling: "Live",
  reconnecting: "Reconnecting",
};

export function BrandHeader({
  user,
  connectionMode,
  showStageLink = false,
}: BrandHeaderProps) {
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6E4DE] bg-white/95 backdrop-blur">
      <div className="h-[3px] bg-[#E9C53A]" aria-hidden="true" />
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-baseline gap-2.5">
          <span className="text-[15px] font-semibold tracking-tight text-[#17181A]">
            {EVENT_NAME}
          </span>
          <span className="hidden truncate text-[13px] text-[#8A8C8F] sm:inline">
            {EVENT_EDITION}
          </span>
        </Link>

        <div className="flex items-center gap-4">
          {connectionMode && (
            <span className="inline-flex items-center gap-2 text-xs text-[#6B6D70]">
              <StatusDot
                tone={
                  connectionMode === "reconnecting" ? "danger" : "success"
                }
                pulse={connectionMode === "polling"}
              />
              {CONNECTION_LABEL[connectionMode]}
            </span>
          )}

          {showStageLink && (
            <Link
              href="/stage"
              target="_blank"
              className="hidden items-center gap-1 text-[13px] text-[#4A4C50] transition-colors hover:text-[#17181A] sm:inline-flex"
            >
              Stage display
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}

          {user && (
            <div className="flex items-center gap-3 border-l border-[#E6E4DE] pl-4">
              <div className="hidden text-right leading-tight sm:block">
                <p className="text-[13px] font-medium text-[#17181A]">
                  {user.displayName}
                </p>
                <p className="text-xs text-[#8A8C8F]">
                  {user.role === "admin" ? "Organising committee" : "Team leader"}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={handleLogout}>
                Sign out
              </Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
