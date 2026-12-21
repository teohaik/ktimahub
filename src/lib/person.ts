import type { Role } from "@/generated/prisma/client";

export const ROLES: Role[] = ["SUPER_ADMIN", "LAND_OWNER", "LEASEHOLDER"];

/** How a person gets into the app, chosen in the admin add/edit form. */
export type AccessMode = "none" | "invite" | "password";

/**
 * Greek tax id (ΑΦΜ) check: 9 digits, last one is the check digit.
 * Sum of digit[i] * 2^(8-i) for the first 8 digits, mod 11, mod 10.
 */
export function isValidAfm(afm: string): boolean {
  if (!/^\d{9}$/.test(afm) || afm === "000000000") return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(afm[i]) * 2 ** (8 - i);
  return (sum % 11) % 10 === Number(afm[8]);
}

/** Display name used across the app (tables, PDFs, navbar): "Επώνυμο Όνομα". */
export function displayName(firstName: string, lastName: string): string {
  return `${lastName.trim()} ${firstName.trim()}`.trim();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PersonInput {
  firstName: string;
  lastName: string;
  fatherName: string | null;
  motherName: string | null;
  afm: string | null;
  idCardNumber: string | null;
  birthDate: Date | null;
  email: string | null;
  roles: Role[];
}

export type PersonParseResult =
  | { ok: true; data: PersonInput }
  | { ok: false; error: string };

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

/**
 * Validate the person part of an add/edit request body.
 * Error codes are translated in the UI under `users.errors.*`.
 */
export function parsePerson(body: Record<string, unknown>): PersonParseResult {
  const firstName = str(body.firstName);
  const lastName = str(body.lastName);
  if (!firstName || !lastName) return { ok: false, error: "name_required" };

  const afmRaw = str(body.afm);
  const afm = afmRaw ? afmRaw.replace(/\s/g, "") : null;
  if (afm && !isValidAfm(afm)) return { ok: false, error: "invalid_afm" };

  const email = str(body.email)?.toLowerCase() ?? null;
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: "invalid_email" };

  let birthDate: Date | null = null;
  const bd = str(body.birthDate);
  if (bd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bd)) return { ok: false, error: "invalid_birth_date" };
    birthDate = new Date(`${bd}T00:00:00Z`);
    if (isNaN(birthDate.getTime()) || birthDate > new Date()) {
      return { ok: false, error: "invalid_birth_date" };
    }
  }

  // Accept `roles: Role[]` (new form) or a single `role` (older clients).
  const rawRoles = Array.isArray(body.roles) ? body.roles : body.role ? [body.role] : [];
  const roles = [...new Set(rawRoles)].filter((r): r is Role => ROLES.includes(r as Role));
  if (roles.length === 0) return { ok: false, error: "role_required" };

  return {
    ok: true,
    data: {
      firstName,
      lastName,
      fatherName: str(body.fatherName),
      motherName: str(body.motherName),
      afm,
      idCardNumber: str(body.idCardNumber)?.toUpperCase() ?? null,
      birthDate,
      email,
      roles,
    },
  };
}

/** Fields returned to the admin users screen. */
export const personSelect = {
  id: true,
  name: true,
  firstName: true,
  lastName: true,
  fatherName: true,
  motherName: true,
  afm: true,
  idCardNumber: true,
  birthDate: true,
  email: true,
  roles: true,
  status: true,
  createdAt: true,
} as const;

/** Label for a leaseholder in pickers: name, plus ΑΦΜ to tell namesakes apart. */
export function leaseholderLabel(p: { name: string | null; afm: string | null }): string | null {
  if (!p.name) return p.afm;
  return p.afm ? `${p.name} · ΑΦΜ ${p.afm}` : p.name;
}
