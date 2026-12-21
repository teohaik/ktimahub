import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { sendInviteEmail } from "@/lib/email";
import type { Role } from "@/generated/prisma/client";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Invite an existing person to create a login.
 * Cancels any open invites for that person or email, marks the person INVITED,
 * creates a fresh invite token and sends the email.
 * The email is sent inside the transaction, so if sending fails nothing changes.
 */
export async function inviteExistingUser({
  userId,
  email,
  roles,
  locale,
}: {
  userId: string;
  email: string;
  roles: Role[];
  locale: string;
}) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

  const invite = await db.$transaction(async (tx) => {
    await tx.invite.updateMany({
      where: { usedAt: null, OR: [{ userId }, { email }] },
      data: { usedAt: new Date() },
    });
    await tx.user.update({
      where: { id: userId },
      data: { email, status: "INVITED" },
    });
    const created = await tx.invite.create({
      data: { email, roles, token, expiresAt, userId },
    });
    await sendInviteEmail({ to: email, token, roles, locale });
    return created;
  }, { timeout: 20_000 });

  return invite;
}
