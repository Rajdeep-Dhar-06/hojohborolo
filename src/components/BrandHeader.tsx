"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { EVENT_EDITION, EVENT_NAME } from "@/config/event";
import type { ConnectionMode } from "@/hooks/useLiveEvent";
import type { UserSession } from "@/types/event";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, StatusDot } from "@/components/ui";

interface BrandHeaderProps {
  user?: UserSession | null;
  connectionMode?: ConnectionMode;
}

const CONNECTION_LABEL: Record<ConnectionMode, string> = {
  polling: "Live",
  reconnecting: "Reconnecting",
};

export function BrandHeader({ user, connectionMode }: BrandHeaderProps) {
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#E6E4DE] bg-white/95 backdrop-blur dark:border-[#2A2F2C] dark:bg-[#161917]/95">
      <div className="h-[3px] bg-[#E9C53A]" aria-hidden="true" />
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-baseline gap-2.5">
          <span className="text-[15px] font-semibold tracking-tight text-[#17181A] dark:text-[#F2F2EE]">
            {EVENT_NAME}
          </span>
          <span className="hidden truncate text-[13px] text-[#8A8C8F] dark:text-[#8E938F] sm:inline">
            {EVENT_EDITION}
          </span>
        </Link>

        <div className="flex items-center gap-3">
          {connectionMode && (
            <span className="inline-flex items-center gap-2 text-xs text-[#6B6D70] dark:text-[#9CA19D]">
              <StatusDot
                tone={connectionMode === "reconnecting" ? "danger" : "success"}
                pulse={connectionMode === "polling"}
              />
              {CONNECTION_LABEL[connectionMode]}
            </span>
          )}

          <ThemeToggle />

          {user && (
            <div className="flex items-center gap-3 border-l border-[#E6E4DE] pl-3 dark:border-[#2A2F2C]">
              <div className="hidden text-right leading-tight sm:block">
                <p className="text-[13px] font-medium text-[#17181A] dark:text-[#F2F2EE]">
                  {user.displayName}
                </p>
                <p className="text-xs text-[#8A8C8F] dark:text-[#8E938F]">
                  {user.role === "admin"
                    ? "Organising Committee"
                    : "Team Representative"}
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
