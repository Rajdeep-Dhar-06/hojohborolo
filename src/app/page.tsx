"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandHeader } from "@/components/BrandHeader";
import { Button, Card, Notice } from "@/components/ui";
import {
  EVENT_EDITION,
  EVENT_NAME,
  EVENT_ORG,
  MAX_GRAND_TOTAL,
  TOTAL_TEAMS,
} from "@/config/event";
import type { UserSession } from "@/types/event";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-[#DCDAD1] bg-white px-3 text-sm text-[#17181A] outline-none transition placeholder:text-[#A3A5A8] focus:border-[#1B5E37] focus:ring-2 focus:ring-[#1B5E37]/15 dark:border-[#313A34] dark:bg-[#121614] dark:text-[#F3F3EE] dark:placeholder:text-[#6E7570] dark:focus:border-[#49B977] dark:focus:ring-[#49B977]/20";

const FORMAT_STATS = [
  { value: String(TOTAL_TEAMS), label: "Finalist Teams" },
  { value: "3 Min", label: "Presentation" },
  { value: "60 Sec", label: "Voting Window" },
];

const SCORING_ROWS = [
  {
    label: "Organising Committee",
    detail: "2 Judges × 30 Pts",
    points: 60,
  },
  {
    label: "Peer Evaluation",
    detail: "19 Teams × 10 Pts",
    points: 190,
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { user: UserSession | null }) => {
        if (!active) return;
        if (data.user) {
          router.replace(data.user.role === "admin" ? "/admin" : "/vote");
        } else {
          setCheckingSession(false);
        }
      })
      .catch(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, accessCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Invalid email or access code.");
        setSubmitting(false);
        return;
      }
      const user = data.user as UserSession;
      router.push(user.role === "admin" ? "/admin" : "/vote");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen">
      <BrandHeader />

      <main className="mx-auto grid max-w-5xl items-start gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.15fr_400px] lg:items-center lg:gap-16 lg:py-16">
        <section>
          <p className="text-xs font-medium tracking-wide text-[#1B5E37] dark:text-[#6FD898]">
            {EVENT_ORG}
          </p>

          <div className="mt-4 flex flex-col items-start gap-3">
            <div className="relative inline-flex items-center rounded-2xl border border-[#E5E2D9] bg-[#FFFDF5] px-5 py-3 shadow-[0_2px_10px_rgba(23,24,26,0.04)] dark:border-[#E9C53A]/35 dark:bg-[#202621] dark:shadow-[0_4px_24px_rgba(233,197,58,0.12)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 hidden rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(254,217,84,0.14),transparent_70%)] dark:block"
              />
              <Image
                src="/hojohborolo-logo.png"
                alt={EVENT_NAME}
                width={368}
                height={171}
                priority
                className="relative h-20 w-auto select-none object-contain sm:h-24 dark:drop-shadow-[0_0_1.5px_rgba(254,217,84,0.85)]"
              />
            </div>
            <h1 className="sr-only">{EVENT_NAME}</h1>
            <p className="text-base font-medium tracking-tight text-[#4A4C50] dark:text-[#C8CEC9] sm:text-lg">
              {EVENT_EDITION} · Official Judging Portal
            </p>
          </div>

          <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-[#6B6D70] dark:text-[#A5ABA6]">
            Twenty finalist teams present for up to three minutes each. Once the
            Organising Committee opens voting after a pitch, participating teams
            and judges submit their scores live.
          </p>

          {/* Event Format Strip */}
          <dl className="mt-7 grid max-w-lg grid-cols-3 divide-x divide-[#E5E2D9] rounded-lg border border-[#E5E2D9] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.03)] dark:divide-[#272E2A] dark:border-[#272E2A] dark:bg-[#161B18] dark:shadow-none">
            {FORMAT_STATS.map((item) => (
              <div key={item.label} className="px-3.5 py-3 sm:px-4">
                <dd className="font-mono text-base font-semibold tracking-tight tabular-nums text-[#17181A] dark:text-[#F3F3EE] sm:text-lg">
                  {item.value}
                </dd>
                <dt className="mt-0.5 text-[11px] font-medium text-[#6B6D70] dark:text-[#A5ABA6] sm:text-xs">
                  {item.label}
                </dt>
              </div>
            ))}
          </dl>

          {/* 250-Point Scoring Ledger */}
          <div className="mt-7 max-w-lg">
            <h2 className="text-xs font-semibold text-[#6B6D70] dark:text-[#A5ABA6]">
              Scoring Breakdown
            </h2>
            <dl className="mt-2.5 divide-y divide-[#E5E2D9] border-y border-[#E5E2D9] text-sm dark:divide-[#272E2A] dark:border-[#272E2A]">
              {SCORING_ROWS.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[1fr_auto_3.5rem] items-baseline gap-4 py-3"
                >
                  <dt className="font-medium text-[#17181A] dark:text-[#F3F3EE]">
                    {row.label}
                  </dt>
                  <dd className="text-xs text-[#8A8C8F] dark:text-[#969D98] sm:text-[13px]">
                    {row.detail}
                  </dd>
                  <dd className="text-right font-mono tabular-nums text-[#17181A] dark:text-[#F3F3EE]">
                    {row.points}
                  </dd>
                </div>
              ))}
              <div className="grid grid-cols-[1fr_auto_3.5rem] items-baseline gap-4 py-3">
                <dt className="font-semibold text-[#17181A] dark:text-[#F3F3EE]">
                  Maximum Total
                </dt>
                <dd />
                <dd className="text-right font-mono font-semibold tabular-nums text-[#1B5E37] dark:text-[#6FD898]">
                  {MAX_GRAND_TOTAL}
                </dd>
              </div>
            </dl>
            <p className="mt-2.5 text-xs text-[#8A8C8F] dark:text-[#868E88]">
              Unsubmitted peer evaluations automatically default to 5 points
              when voting closes.
            </p>
          </div>
        </section>

        <section>
          <Card>
            <div
              className="h-[3px] bg-[#1B5E37] dark:bg-[#2E8F57]"
              aria-hidden="true"
            />
            <div className="p-6 sm:p-8">
              <h2 className="text-lg font-semibold text-[#17181A] dark:text-[#F3F3EE]">
                Sign In
              </h2>
              <p className="mt-1 text-sm text-[#6B6D70] dark:text-[#A5ABA6]">
                Sign in with your registered email and team access code.
              </p>

              {checkingSession ? (
                <p className="py-12 text-center text-sm text-[#8A8C8F] dark:text-[#868E88]">
                  Verifying Session…
                </p>
              ) : (
                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="email"
                      className="block text-[13px] font-medium text-[#17181A] dark:text-[#F3F3EE]"
                    >
                      Email Address
                    </label>
                    <input
                      id="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="accessCode"
                      className="block text-[13px] font-medium text-[#17181A] dark:text-[#F3F3EE]"
                    >
                      Access Code
                    </label>
                    <input
                      id="accessCode"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value)}
                      placeholder="Enter Access Code"
                      className={INPUT_CLASS}
                    />
                  </div>

                  {error && <Notice tone="danger">{error}</Notice>}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={submitting}
                    className="w-full"
                  >
                    {submitting ? "Signing In…" : "Sign In"}
                  </Button>
                </form>
              )}
            </div>
          </Card>

          <p className="mt-4 text-center text-[13px] text-[#8A8C8F] dark:text-[#868E88]">
            Looking for final standings?{" "}
            <Link
              href="/results"
              className="font-medium text-[#1B5E37] underline-offset-4 hover:underline dark:text-[#6FD898]"
            >
              Official Results
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
