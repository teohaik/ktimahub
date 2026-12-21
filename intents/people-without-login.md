# Intent: People without a login (leaseholders as records, login optional)

**Status:** Design approved 2026-12-21, in progress
**Created:** 2026-12-21
**Area:** Super Admin — Users (`/users`), Land Owner — field form (leaseholder picker)

## Goal

Today a field can only get a leaseholder who has a user account, because the "Add user" form
requires an email and a password. The owner wants every leaseholder to exist in the system as a
person with their details, whether or not they can log in. Logging in becomes an optional extra:
the admin can, whenever they want, enter an email and send an invitation to create an account.

## What we found in the code

- A leaseholder is already just a `User` row with role `LEASEHOLDER`. `Field.leaseholderId` and
  `CropHistory.leaseholderId` point at `User`.
- `User.email` and `User.password` are already nullable in the database. The block is only in the
  form (`UsersManager.tsx`, email + password `required`) and the API (`POST/PUT /api/users` return
  400 without email).
- Login already refuses users with no password (credentials) and Google needs a matching email,
  so a person with no email and no password cannot log in. No auth change is needed for that.
- The invite flow (`POST /api/invites`) creates a new `INVITED` user by email. It cannot yet
  invite a person who already exists without an email.

## Decision: keep one table (`User` = person)

We extend `User` instead of adding a separate `Leaseholder`/`Person` table. Fields, crop history
and the leaseholder's own "my fields" view already use `User`, so nothing has to be re-linked,
and a person who later gets a login keeps the same id, fields and history.

## Data model changes (one Prisma migration)

New columns on `User`, all nullable in the database so existing rows stay valid:

| Column | Greek label | Required in the form |
|---|---|---|
| `firstName` | Όνομα | yes |
| `lastName` | Επώνυμο | yes |
| `fatherName` | Πατρώνυμο | no |
| `motherName` | Μητρώνυμο | no |
| `afm` | ΑΦΜ | no (optional for everyone) |
| `idCardNumber` | ΑΔΤ | no |
| `birthDate` (date only) | Ημ. Γέννησης | no |

- `name` stays and is kept in sync as `"Επώνυμο Όνομα"` on every save, so tables, PDFs, the
  navbar and NextAuth keep working unchanged. Sorting by `name` then sorts by surname.
- Migration backfills `firstName`/`lastName` from today's `name` (last word = surname is a guess,
  so the admin can fix any row by editing it).
- New `UserStatus` value `NO_ACCOUNT`: a person on record with no login. Badge in the users table:
  "Χωρίς λογαριασμό". Existing values stay (`INVITED`, `PENDING_VERIFICATION`, `ACTIVE`).
- `afm` unique when filled (Postgres unique allows many NULLs).

## Validation

- ΑΦΜ: 9 digits plus the standard Greek check-digit test. Stored as the 9 digits.
- ΑΔΤ: free text, trimmed and upper-cased (formats differ between old and new ID cards).
- Email: optional; when given it must be valid and not used by another person.
- Birth date: in the past.

## Super Admin — Add / Edit person form

One form for adding and editing, grouped in two sections:

1. **Στοιχεία** (details): Όνομα*, Επώνυμο*, Πατρώνυμο, Μητρώνυμο, ΑΦΜ, ΑΔΤ, Ημ. Γέννησης, Ρόλος.
2. **Πρόσβαση στην εφαρμογή** (app access), a choice of three:
   - **Χωρίς λογαριασμό** (default): email optional, no password. Status `NO_ACCOUNT`.
   - **Αποστολή πρόσκλησης με email**: email becomes required; on save the person is created and
     the invitation email goes out (existing invite email and accept page). Status `INVITED`.
   - **Ορισμός κωδικού τώρα**: email and password required, as today. Status `ACTIVE`. Kept for
     people who can't manage an invite email (e.g. elderly leaseholders); the form notes that the
     invitation is the safer option.

On mobile the sections stack in one column (hard requirement of the app).

## Users table

- Columns: Ονοματεπώνυμο, ΑΦΜ, Email (or "—"), Ρόλος, Πρόσβαση (badge: Χωρίς λογαριασμό /
  Πρόσκληση εστάλη / Ενεργός), Ενέργειες.
- New row action **"Αποστολή πρόσκλησης"** for `NO_ACCOUNT` and `INVITED` people: asks for the email
  if it is empty, then sends the invite. For `INVITED` it resends (old link cancelled).
- The separate "Invite user" modal goes away: inviting is now part of add/edit and the row action.

## Invite flow changes

- `POST /api/invites` accepts `userId` (invite an existing person) as well as today's `email`
  (kept for compatibility). With `userId` it saves the email on that person, sets `INVITED`,
  creates the invite linked to them and sends the email.
- Accept page: shows the person's name read-only when we already have it, and only asks for a
  password (or Google). It no longer overwrites the name the admin entered.
- Google accept (`finalize`) already links by email to the existing row, so the person keeps their
  fields and history.

## Leaseholder picker (field form, crop history)

- Lists every person with role `LEASEHOLDER`, whatever their access status (today `fields/new` and
  `fields/[id]` already do; `crop-history` filters `status: ACTIVE` and must drop that filter).
- Shows `Επώνυμο Όνομα` and, when present, the ΑΦΜ to tell namesakes apart.

## Deleting a person

Unchanged for now (admin only). Note: deleting a leaseholder clears them from crop history
(`SetNull`) and fails if fields still point at them; we keep that behaviour.

## Out of scope (possible later)

- Land Owner adding a new leaseholder straight from the field form ("+ Νέος ενοικιαστής").
- Leaseholders scoped per land owner (today every owner sees every leaseholder).
- Address, phone, IBAN.

## Tests

- E2E (admin): add a person with no account, assign them to a field as leaseholder, then send an
  invite from the row action.
- E2E (admin): ΑΦΜ check-digit rejects a wrong number; duplicate ΑΦΜ is rejected.
- Unit: ΑΦΜ validator, name sync (`"Επώνυμο Όνομα"`).

## Owner answers (2026-12-21)

1. ΑΦΜ is optional for everyone (the role may not be known when a person is first entered).
2. ΑΦΜ is unique: one record per person.
3. Keep "Ορισμός κωδικού τώρα" as an optional, secondary choice; invitation is the normal path.
