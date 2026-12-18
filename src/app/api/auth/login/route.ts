import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { constantTimeEqual, createRateLimiter } from "@/lib/session";
import type { UserSession } from "@/types/event";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  accessCode: z.string().trim().min(1, "Access code is required."),
});

const loginLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxAttempts: 15,
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login payload." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const accessCode = parsed.data.accessCode;

    const forwardedFor = req.headers.get("x-forwarded-for");
    const ip = forwardedFor?.split(",")[0]?.trim() || "local";
    const rateKey = `${ip}:${email}`;
    const rateCheck = loginLimiter.check(rateKey);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many login attempts. Please wait ${rateCheck.retryAfterSec}s and try again.`,
        },
        { status: 429 }
      );
    }

    const { accounts } = await getCollections();
    const account = await accounts.findOne({ email });

    if (!account || !constantTimeEqual(accessCode, account.accessCode.trim())) {
      return NextResponse.json(
        { error: "Invalid email or access code." },
        { status: 401 }
      );
    }

    loginLimiter.reset(rateKey);

    const user: UserSession = {
      email: account.email,
      role: account.role,
      displayName: account.displayName,
      teamId: account.teamId ?? null,
    };

    await setSessionCookie(user);

    return NextResponse.json({ user });
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
