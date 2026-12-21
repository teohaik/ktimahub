import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { displayName, parsePerson, personSelect } from "@/lib/person";
import { inviteExistingUser } from "@/lib/invites";
import { uniqueConflict } from "@/lib/prisma-errors";
import { checkRateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Params) {
  const session = await auth();
  if (!session?.user || session.user.activeRole !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = (await req.json()) as Record<string, unknown>;
  const parsed = parsePerson(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const person = parsed.data;

  const existing = await db.user.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // Don't let the admin lock themselves out of user management.
  if (id === session.user.id && !person.roles.includes("SUPER_ADMIN")) {
    return NextResponse.json({ error: "cannot_remove_own_admin" }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  const sendInvite = body.access === "invite";
  const locale = typeof body.locale === "string" ? body.locale : "el";
  const hasLogin = existing.status === "ACTIVE" || existing.status === "PENDING_VERIFICATION";

  // A person who can log in (or is about to) needs an email.
  if (!person.email && (hasLogin || password || sendInvite)) {
    return NextResponse.json({ error: "email_required" }, { status: 400 });
  }
  if (password && password.length < 8) {
    return NextResponse.json({ error: "password_too_short" }, { status: 400 });
  }
  if (sendInvite && hasLogin) {
    return NextResponse.json({ error: "already_active" }, { status: 409 });
  }
  if (sendInvite) {
    const { allowed } = await checkRateLimit("invite", session.user.id);
    if (!allowed) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }

  const data: Record<string, unknown> = {
    ...person,
    name: displayName(person.firstName, person.lastName),
  };

  if (password) {
    data.password = await bcrypt.hash(password, 12);
    data.status = "ACTIVE";
  } else if (existing.status === "INVITED" && person.email !== existing.email) {
    // The pending invitation went to another address: cancel it. The admin can send a new one.
    await db.invite.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: new Date() } });
    data.status = "NO_ACCOUNT";
  }

  let user;
  try {
    user = await db.user.update({ where: { id }, data, select: personSelect });
  } catch (err) {
    const conflict = uniqueConflict(err);
    if (conflict) return conflict;
    throw err;
  }

  if (sendInvite && !password) {
    try {
      await inviteExistingUser({ userId: id, email: person.email!, roles: person.roles, locale });
      user = { ...user, status: "INVITED" as const };
    } catch (err) {
      console.error("invite email failed", err);
      return NextResponse.json({ ...user, inviteFailed: true });
    }
  }

  return NextResponse.json(user);
}

export async function DELETE(_req: Request, { params }: Params) {
  const session = await auth();
  if (!session?.user || session.user.activeRole !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  await db.user.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
