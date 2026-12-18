import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth";
import { DatabaseConfigError, getCollections } from "@/lib/db";
import { isMemoryDbEnabled, memoryStore } from "@/lib/memoryStore";
import { constantTimeEqual, createRateLimiter } from "@/lib/session";
import type { UserRole, UserSession } from "@/types/event";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  accessCode: z.string().trim().min(1, "Access code is required."),
});

const loginLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxAttempts: 15,
});

interface AccountLookup {
  email: string;
  role: UserRole;
  displayName: string;
  teamId: string | null;
  accessCode: string;
}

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

    let account: AccountLookup | null = null;
    if (isMemoryDbEnabled()) {
      const mem = memoryStore.findAccount(email);
      if (mem) {
        account = {
          email: mem.email,
          role: mem.role,
          displayName: mem.display_name,
          teamId: mem.team_id,
          accessCode: mem.access_code,
        };
      }
    } else {
      const { accounts } = await getCollections();
      const doc = await accounts.findOne({ email });
      if (doc) {
        account = {
          email: doc.email,
          role: doc.role,
          displayName: doc.displayName,
          teamId: doc.teamId ?? null,
          accessCode: doc.accessCode,
        };
      }
    }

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
      teamId: account.teamId,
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
