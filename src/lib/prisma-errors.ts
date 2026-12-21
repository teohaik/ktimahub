import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

/** Turn a unique-constraint error on User into a 409 naming the field that clashed. */
export function uniqueConflict(err: unknown): NextResponse | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    const target = JSON.stringify(err.meta ?? {});
    const error = target.includes("afm") ? "afm_taken" : "email_taken";
    return NextResponse.json({ error }, { status: 409 });
  }
  return null;
}
