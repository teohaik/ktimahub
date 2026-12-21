"use client";

import { useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { isValidAfm } from "@/lib/person";

type Role = "SUPER_ADMIN" | "LAND_OWNER" | "LEASEHOLDER";
type Status = "NO_ACCOUNT" | "INVITED" | "PENDING_VERIFICATION" | "ACTIVE";
type Access = "none" | "invite" | "password";

export interface Person {
  id: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  fatherName: string | null;
  motherName: string | null;
  afm: string | null;
  idCardNumber: string | null;
  birthDate: Date | string | null;
  email: string | null;
  roles: Role[];
  status: Status;
  createdAt: Date | string;
}

const ROLES: Role[] = ["SUPER_ADMIN", "LAND_OWNER", "LEASEHOLDER"];

const roleBadge: Record<Role, string> = {
  SUPER_ADMIN: "bg-purple-100 text-purple-800",
  LAND_OWNER: "bg-green-100 text-green-800",
  LEASEHOLDER: "bg-blue-100 text-blue-800",
};

const statusBadge: Record<Status, string> = {
  NO_ACCOUNT: "bg-gray-100 text-gray-700",
  INVITED: "bg-amber-100 text-amber-800",
  PENDING_VERIFICATION: "bg-amber-100 text-amber-800",
  ACTIVE: "bg-green-100 text-green-800",
};

const canInvite = (u: Person) => u.status === "NO_ACCOUNT" || u.status === "INVITED";

export default function UsersManager({ users: initial }: { users: Person[] }) {
  const t = useTranslations();
  const [users, setUsers] = useState(initial);
  const [modal, setModal] = useState<"add" | "edit" | "invite" | null>(null);
  const [selected, setSelected] = useState<Person | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  function open(kind: "add" | "edit" | "invite", u: Person | null = null) {
    setSelected(u);
    setModal(kind);
  }

  async function handleDelete(id: string) {
    if (!confirm(t("common.confirm") + "?")) return;
    setDeleting(id);
    await fetch(`/api/users/${id}`, { method: "DELETE" });
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setDeleting(null);
  }

  function onSaved(user: Person) {
    setUsers((prev) =>
      prev.some((u) => u.id === user.id)
        ? prev.map((u) => (u.id === user.id ? user : u))
        : [...prev, user].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "el"))
    );
    setModal(null);
  }

  function RoleBadges({ u }: { u: Person }) {
    return (
      <>
        {u.roles.map((r) => (
          <span key={r} className={`inline-flex mr-1 px-2 py-0.5 text-xs font-medium rounded-full ${roleBadge[r]}`}>
            {t(`users.${r}`)}
          </span>
        ))}
      </>
    );
  }

  function StatusBadge({ u }: { u: Person }) {
    return (
      <span className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full ${statusBadge[u.status]}`}>
        {t(`users.status.${u.status}`)}
      </span>
    );
  }

  function Actions({ u }: { u: Person }) {
    return (
      <div className="flex flex-wrap gap-3">
        <button onClick={() => open("edit", u)} className="text-green-600 hover:text-green-800 text-xs font-medium">
          {t("common.edit")}
        </button>
        {canInvite(u) && (
          <button onClick={() => open("invite", u)} className="text-amber-700 hover:text-amber-900 text-xs font-medium">
            {u.status === "INVITED" ? t("users.resendInvite") : t("users.sendInvite")}
          </button>
        )}
        <button
          onClick={() => handleDelete(u.id)}
          disabled={deleting === u.id}
          className="text-red-500 hover:text-red-700 text-xs font-medium disabled:opacity-40"
        >
          {t("common.delete")}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-100">
          <p className="text-sm text-gray-500">{t("users.count", { count: users.length })}</p>
          <button
            onClick={() => open("add")}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
          >
            <span>+</span> {t("users.addUser")}
          </button>
        </div>

        {/* Mobile */}
        <div className="sm:hidden divide-y divide-gray-100">
          {users.map((u) => (
            <div key={u.id} className="p-4 space-y-1.5" data-testid="user-card">
              <p className="font-medium text-gray-900">{u.name}</p>
              {u.afm && <p className="text-xs text-gray-500">{t("users.afm")}: {u.afm}</p>}
              {u.email && <p className="text-xs text-gray-500 truncate">{u.email}</p>}
              <div className="flex flex-wrap gap-1 items-center">
                <RoleBadges u={u} />
                <StatusBadge u={u} />
              </div>
              <Actions u={u} />
            </div>
          ))}
        </div>

        {/* Desktop */}
        <table className="hidden sm:table w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
              <th className="px-5 py-3 font-semibold">{t("users.fullName")}</th>
              <th className="px-5 py-3 font-semibold">{t("users.afm")}</th>
              <th className="px-5 py-3 font-semibold">{t("users.email")}</th>
              <th className="px-5 py-3 font-semibold">{t("users.role")}</th>
              <th className="px-5 py-3 font-semibold">{t("users.access")}</th>
              <th className="px-5 py-3 font-semibold">{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-gray-50">
                <td className="px-5 py-3 font-medium text-gray-900">{u.name}</td>
                <td className="px-5 py-3 text-gray-600 tabular-nums">{u.afm ?? "—"}</td>
                <td className="px-5 py-3 text-gray-600">{u.email ?? "—"}</td>
                <td className="px-5 py-3"><RoleBadges u={u} /></td>
                <td className="px-5 py-3"><StatusBadge u={u} /></td>
                <td className="px-5 py-3"><Actions u={u} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(modal === "add" || modal === "edit") && (
        <PersonModal user={modal === "edit" ? selected : null} onClose={() => setModal(null)} onSaved={onSaved} />
      )}

      {modal === "invite" && selected && (
        <InviteModal user={selected} onClose={() => setModal(null)} onSent={onSaved} />
      )}
    </>
  );
}

function useErrorText() {
  const t = useTranslations("users.errors");
  return (code: string) => (t.has(code) ? t(code) : t("generic"));
}

function PersonModal({
  user,
  onClose,
  onSaved,
}: {
  user: Person | null;
  onClose: () => void;
  onSaved: (u: Person) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const isEdit = !!user;
  const hasLogin = user?.status === "ACTIVE" || user?.status === "PENDING_VERIFICATION";

  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [fatherName, setFatherName] = useState(user?.fatherName ?? "");
  const [motherName, setMotherName] = useState(user?.motherName ?? "");
  const [afm, setAfm] = useState(user?.afm ?? "");
  const [idCardNumber, setIdCardNumber] = useState(user?.idCardNumber ?? "");
  const [birthDate, setBirthDate] = useState(toDateInput(user?.birthDate));
  const [email, setEmail] = useState(user?.email ?? "");
  const [roles, setRoles] = useState<Role[]>(user?.roles?.length ? user.roles : ["LEASEHOLDER"]);
  const [access, setAccess] = useState<Access>("none");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const emailRequired = hasLogin || access !== "none";
  const afmInvalid = afm.trim() !== "" && !isValidAfm(afm.replace(/\s/g, ""));

  function toggleRole(r: Role) {
    setRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (afmInvalid) return setError(errorText("invalid_afm"));
    if (roles.length === 0) return setError(errorText("role_required"));
    setSaving(true);
    setError("");
    const body = {
      firstName, lastName, fatherName, motherName, afm, idCardNumber, birthDate, email, roles, locale,
      ...(isEdit ? {} : { access }),
      ...(isEdit && access === "invite" ? { access } : {}),
      ...((access === "password" || hasLogin) && password ? { password } : {}),
    };
    const res = await fetch(isEdit ? `/api/users/${user!.id}` : "/api/users", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(errorText(d.error ?? "generic"));
      return;
    }
    const saved = await res.json();
    if (saved.inviteFailed) alert(errorText("invite_failed"));
    onSaved(saved);
  }

  const accessOptions: Access[] = ["none", "invite", "password"];

  return (
    <Modal title={isEdit ? t("users.editUser") : t("users.addUser")} onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate={false}>
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("users.detailsSection")}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t("users.firstName")}>
              <input name="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} required className={inp} />
            </Field>
            <Field label={t("users.lastName")}>
              <input name="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} required className={inp} />
            </Field>
            <Field label={t("users.fatherName")} optional>
              <input name="fatherName" value={fatherName} onChange={(e) => setFatherName(e.target.value)} className={inp} />
            </Field>
            <Field label={t("users.motherName")} optional>
              <input name="motherName" value={motherName} onChange={(e) => setMotherName(e.target.value)} className={inp} />
            </Field>
            <Field label={t("users.afm")} optional error={afmInvalid ? t("users.errors.invalid_afm") : undefined}>
              <input
                name="afm"
                value={afm}
                onChange={(e) => setAfm(e.target.value)}
                inputMode="numeric"
                maxLength={11}
                aria-invalid={afmInvalid}
                className={`${inp} ${afmInvalid ? "border-red-400 focus:ring-red-400" : ""}`}
              />
            </Field>
            <Field label={t("users.idCardNumber")} optional>
              <input name="idCardNumber" value={idCardNumber} onChange={(e) => setIdCardNumber(e.target.value)} className={inp} />
            </Field>
            <Field label={t("users.birthDate")} optional>
              <input name="birthDate" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} max={new Date().toISOString().slice(0, 10)} className={inp} />
            </Field>
          </div>
          <fieldset>
            <legend className="block text-sm font-medium text-gray-700 mb-1">{t("users.role")}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {ROLES.map((r) => (
                <label key={r} className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={roles.includes(r)} onChange={() => toggleRole(r)} className="accent-green-600" />
                  {t(`users.${r}`)}
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="space-y-3 border-t border-gray-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{t("users.accessSection")}</h3>

          {hasLogin ? (
            <p className="text-sm text-gray-600">
              <span className={`inline-flex mr-2 px-2 py-0.5 text-xs font-medium rounded-full ${statusBadge[user!.status]}`}>
                {t(`users.status.${user!.status}`)}
              </span>
            </p>
          ) : (
            <div className="space-y-2" role="radiogroup">
              {isEdit && (
                <p className="text-sm text-gray-600">
                  <span className={`inline-flex mr-2 px-2 py-0.5 text-xs font-medium rounded-full ${statusBadge[user!.status]}`}>
                    {t(`users.status.${user!.status}`)}
                  </span>
                </p>
              )}
              {accessOptions.map((a) => (
                <label
                  key={a}
                  className={`flex items-start gap-3 rounded-lg border px-3 py-2 cursor-pointer ${access === a ? "border-green-500 bg-green-50" : "border-gray-200"}`}
                >
                  <input type="radio" name="access" value={a} checked={access === a} onChange={() => setAccess(a)} className="mt-1 accent-green-600" />
                  <span>
                    <span className="block text-sm font-medium text-gray-800">
                      {t(isEdit && a === "none" ? "users.accessOption.keep" : `users.accessOption.${a}`)}
                    </span>
                    <span className="block text-xs text-gray-500">
                      {t(isEdit && a === "none" ? "users.accessHint.keep" : `users.accessHint.${a}`)}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}

          <Field label={t("users.email")} optional={!emailRequired}>
            <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required={emailRequired} className={inp} />
          </Field>

          {(access === "password" || hasLogin) && (
            <Field label={t("users.password")} hint={hasLogin ? t("users.passwordKeep") : undefined}>
              <input
                name="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!hasLogin}
                minLength={8}
                autoComplete="new-password"
                className={inp}
              />
            </Field>
          )}
        </section>

        {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2" role="alert">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50">
            {t("common.cancel")}
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
            {saving ? "..." : access === "invite" ? t("users.saveAndInvite") : t("common.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function InviteModal({ user, onClose, onSent }: { user: Person; onClose: () => void; onSent: (u: Person) => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const [email, setEmail] = useState(user.email ?? "");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError("");
    const res = await fetch("/api/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, email, locale }),
    });
    setSending(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(errorText(d.error ?? "generic"));
      return;
    }
    setSent(true);
  }

  function done() {
    onSent({ ...user, email: email.trim().toLowerCase(), status: "INVITED" });
  }

  return (
    <Modal title={`${t("users.sendInvite")}: ${user.name ?? ""}`} onClose={sent ? done : onClose}>
      {sent ? (
        <div className="p-8 text-center space-y-3">
          <div className="text-4xl">✉️</div>
          <p className="font-semibold text-gray-900">{t("invite.sent")}</p>
          <p className="text-sm text-gray-500">{t("invite.sentDesc", { email })}</p>
          <button onClick={done} className="mt-4 px-5 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700">
            {t("common.confirm")}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-gray-600">{t("users.accessHint.invite")}</p>
          <Field label={t("users.email")}>
            <input name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus placeholder="user@example.com" className={inp} />
          </Field>
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2" role="alert">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50">
              {t("common.cancel")}
            </button>
            <button type="submit" disabled={sending} className="px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50">
              {sending ? "..." : t("users.sendInvite")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/40 backdrop-blur-sm">
      <div role="dialog" aria-label={title} className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 bg-white flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} aria-label="close" className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Date from the server page (Date object) or the API (ISO string) → "YYYY-MM-DD". */
function toDateInput(v: Date | string | null | undefined): string {
  if (!v) return "";
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

const inp = "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500";

function Field({
  label,
  hint,
  optional,
  error,
  children,
}: {
  label: string;
  hint?: string;
  optional?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("users");
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">
        {label}
        {optional && <span className="text-gray-400 font-normal ml-1">{t("optional")}</span>}
        {hint && <span className="text-gray-400 font-normal ml-1">{hint}</span>}
      </span>
      {children}
      {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
    </label>
  );
}
