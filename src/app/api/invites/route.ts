import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { sendInviteEmail } from "@/lib/email";
import { randomBytes } from "crypto";
import type { Role } from "@/generated/prisma/client";
import { checkRateLimit } from "@/lib/rate-limit";
import { inviteExistingUser } from "@/lib/invites";
import { uniqueConflict } from "@/lib/prisma-errors";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.activeRole !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { allowed } = await checkRateLimit("invite", session.user.id);
  if (!allowed) {
    return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }

  const body = await req.json();
  const { email, roles, locale, userId } = body as {
    email: string;
    roles: Role[];
    locale?: string;
    userId?: string;
  };

  // Invite a person who is already on record (e.g. a leaseholder with no login yet).
  if (userId) {
    const person = await db.user.findUnique({ where: { id: userId } });
    if (!person) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    if (person.status === "ACTIVE" || person.status === "PENDING_VERIFICATION") {
      return NextResponse.json({ error: "already_active" }, { status: 409 });
    }
    const to = (email?.trim().toLowerCase() || person.email) ?? "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return NextResponse.json({ error: "email_required" }, { status: 400 });
    }
    try {
      const invite = await inviteExistingUser({
        userId,
        email: to,
        roles: person.roles,
        locale: locale ?? "el",
      });
      return NextResponse.json(invite, { status: 201 });
    } catch (err) {
      const conflict = uniqueConflict(err);
      if (conflict) return conflict;
      console.error("invite email failed", err);
      return NextResponse.json({ error: "invite_send_failed" }, { status: 502 });
    }
  }

  if (!email || !roles?.length) {
    return NextResponse.json(
      { error: "email and roles are required" },
      { status: 400 }
    );
  }

  // Block if a user with this email is already ACTIVE
  const existing = await db.user.findUnique({ where: { email } });
  if (existing?.status === "ACTIVE") {
    return NextResponse.json(
      { error: "A user with this email is already registered" },
      { status: 409 }
    );
  }

  // Cancel any existing unused invites for this email
  await db.invite.updateMany({
    where: { email, usedAt: null },
    data: { usedAt: new Date() },
  });

  // Reuse the INVITED user if one already exists, otherwise create it
  let invitedUser;
  if (existing && (existing.status === "INVITED" || existing.status === "NO_ACCOUNT")) {
    invitedUser = await db.user.update({
      where: { id: existing.id },
      data: { roles, status: "INVITED" },
    });
  } else {
    invitedUser = await db.user.create({
      data: { email, roles, status: "INVITED" },
    });
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  const invite = await db.invite.create({
    data: { email, roles, token, expiresAt, userId: invitedUser.id },
  });

  await sendInviteEmail({
    to: email,
    token,
    roles,
    locale: locale ?? "el",
  });

  return NextResponse.json(invite, { status: 201 });
}
