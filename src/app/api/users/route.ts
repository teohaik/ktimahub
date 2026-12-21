import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import bcrypt from "bcryptjs";
import { uniqueConflict } from "@/lib/prisma-errors";
import { displayName, parsePerson, personSelect, type AccessMode } from "@/lib/person";
import { inviteExistingUser } from "@/lib/invites";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.activeRole !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const users = await db.user.findMany({
    select: personSelect,
    orderBy: { name: "asc" },
  });

  return NextResponse.json(users);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user || session.user.activeRole !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const parsed = parsePerson(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const person = parsed.data;

  const access = (body.access ?? (body.password ? "password" : "none")) as AccessMode;
  const password = typeof body.password === "string" ? body.password : "";
  const locale = typeof body.locale === "string" ? body.locale : "el";

  if (access !== "none" && !person.email) {
    return NextResponse.json({ error: "email_required" }, { status: 400 });
  }
  if (access === "password" && password.length < 8) {
    return NextResponse.json({ error: "password_too_short" }, { status: 400 });
  }
  if (access === "invite") {
    const { allowed } = await checkRateLimit("invite", session.user.id);
    if (!allowed) return NextResponse.json({ error: "too_many_requests" }, { status: 429 });
  }

  let user;
  try {
    user = await db.user.create({
      data: {
        ...person,
        name: displayName(person.firstName, person.lastName),
        password: access === "password" ? await bcrypt.hash(password, 12) : null,
        status: access === "password" ? "ACTIVE" : "NO_ACCOUNT",
      },
      select: personSelect,
    });
  } catch (err) {
    const conflict = uniqueConflict(err);
    if (conflict) return conflict;
    throw err;
  }

  if (access === "invite") {
    try {
      await inviteExistingUser({ userId: user.id, email: person.email!, roles: person.roles, locale });
      user = { ...user, status: "INVITED" as const };
    } catch (err) {
      // The person is saved; only the email failed. The admin can retry from the row action.
      console.error("invite email failed", err);
      return NextResponse.json({ ...user, inviteFailed: true }, { status: 201 });
    }
  }

  return NextResponse.json(user, { status: 201 });
}
