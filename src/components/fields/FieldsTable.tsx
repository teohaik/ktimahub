"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ktimatologioMapUrl } from "@/lib/ktimatologio";
import { buildSearchText, matchesSearch, searchTerms } from "@/lib/search";

interface CropOption {
  id: string;
  nameEl: string;
  nameEn: string;
}

interface Field {
  id: string;
  name: string;
  fieldNumber: string | null;
  kaek: string;
  atak: string | null;
  officialArea: number;
  calculatedArea: number | null;
  ownershipPercentage: number | null;
  cropId: string | null;
  crop: { id: string; nameEl: string; nameEn: string } | null;
  leaseholder: { id: string; name: string | null } | null;
}

interface Props {
  fields: Field[];
  crops?: CropOption[];
  locale: string;
}

type SortKey = "name" | "officialArea" | "calculatedArea";
type SortDir = "asc" | "desc";

// Columns of the desktop table (incl. actions), for full-width rows
const COLUMN_COUNT = 11;

function fmt(n: number | null | undefined) {
  if (n == null) return "—";
  return n.toLocaleString("el-GR", { maximumFractionDigits: 0 });
}

export default function FieldsTable({ fields, locale }: Props) {
  const t = useTranslations();
  const router = useRouter();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [rows, setRows] = useState(fields);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [ownershipFilter, setOwnershipFilter] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [cropFilter, setCropFilter] = useState<string[]>([]);

  const ownershipOptions = Array.from(
    new Set(rows.map((f) => f.ownershipPercentage).filter((p): p is number => p != null))
  ).sort((a, b) => a - b);

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  // A filter whose chips are gone (last field at that % deleted, or a single option left) no longer applies
  const activeOwnership =
    ownershipFilter != null && ownershipOptions.length > 1 && ownershipOptions.includes(ownershipFilter)
      ? ownershipFilter
      : null;

  // Crop filter options: only crops that appear in the owner's fields (within the current ownership filter),
  // plus "no crop" if such fields exist. Crops already ticked stay listed so they can be unticked.
  const cropOptions = useMemo(() => {
    const visible = rows.filter((f) => activeOwnership == null || f.ownershipPercentage === activeOwnership);
    const keep = (f: Field) => visible.includes(f) || cropFilter.includes(f.crop?.id ?? NO_CROP);
    const byId = new Map<string, { nameEl: string; nameEn: string }>();
    for (const f of rows) if (f.crop && keep(f)) byId.set(f.crop.id, f.crop);
    const opts: CropFilterOption[] = [...byId.entries()]
      .map(([id, c]) => ({ id, label: locale.startsWith("el") ? c.nameEl : c.nameEn }))
      .sort((a, b) => a.label.localeCompare(b.label, "el"));
    if (rows.some((f) => !f.crop && keep(f))) opts.push({ id: NO_CROP, label: t("fields.filterNoCrop") });
    return opts;
  }, [rows, activeOwnership, cropFilter, locale, t]);

  // Selected crops that no longer exist in the table (field deleted) are ignored
  const activeCrops = cropFilter.filter((id) => cropOptions.some((o) => o.id === id));

  // Global search over every displayed column (both crop languages; numbers as shown and as raw digits).
  // The normalized text is built once per row; each keystroke only re-runs the substring checks.
  const searchText = useMemo(
    () => new Map(rows.map((f) => [f.id, buildSearchText([
      f.kaek, f.atak, f.name, f.fieldNumber,
      f.crop?.nameEl, f.crop?.nameEn, f.leaseholder?.name,
      ...[f.officialArea, f.calculatedArea].flatMap((n) => (n == null ? [] : [fmt(n), String(n)])),
      f.ownershipPercentage != null ? `${f.ownershipPercentage}%` : null,
    ])])),
    [rows]
  );
  const terms = searchTerms(query);
  const filtered = rows.filter((f) =>
    (activeOwnership == null || f.ownershipPercentage === activeOwnership) &&
    (activeCrops.length === 0 || activeCrops.includes(f.crop?.id ?? NO_CROP)) &&
    matchesSearch(searchText.get(f.id) ?? "", terms)
  );

  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    if (sortKey === "name") cmp = a.name.localeCompare(b.name, "el");
    else if (sortKey === "officialArea") cmp = a.officialArea - b.officialArea;
    else if (sortKey === "calculatedArea") cmp = (a.calculatedArea ?? -1) - (b.calculatedArea ?? -1);
    return sortDir === "asc" ? cmp : -cmp;
  });

  async function handleDelete(id: string) {
    if (!confirm(t("common.confirm") + "?")) return;
    setDeleting(id);
    await fetch(`/api/fields/${id}`, { method: "DELETE" });
    setRows((prev) => prev.filter((f) => f.id !== id));
    setDeleting(null);
  }

  const cropName = (c: { nameEl: string; nameEn: string }) => locale.startsWith("el") ? c.nameEl : c.nameEn;

  // Exports exactly what the desktop table shows: current ownership and crop filters, search and sort order, no actions column.
  // Semicolon delimiter + UTF-8 BOM so Greek-locale Excel opens it in columns with correct characters.
  function handleExportCsv() {
    const isEl = locale.startsWith("el");
    const num = (n: number | null | undefined) =>
      n == null ? "" : n.toLocaleString(isEl ? "el-GR" : "en-US", { maximumFractionDigits: 2, useGrouping: false });
    const header = [
      t("fields.fieldId"), t("fields.kaek"), t("fields.atak"), t("fields.name"), t("fields.fieldNumber"),
      t("fields.officialArea"), t("fields.calculatedArea"), t("fields.ownership"), t("fields.crop"), t("fields.leaseholder"),
    ];
    const body = sorted.map((f, i) => [
      String(i + 1), f.kaek, f.atak ?? "", f.name, f.fieldNumber ?? "",
      num(f.officialArea), num(f.calculatedArea), num(f.ownershipPercentage),
      f.crop ? cropName(f.crop) : "", f.leaseholder?.name ?? "",
    ]);
    const csv = [header, ...body]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");

    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `ktimahub-fields-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalOfficial = sorted.reduce((s, f) => s + f.officialArea, 0);
  const totalCalculated = sorted.reduce((s, f) => s + (f.calculatedArea ?? 0), 0);
  const hasAnyCalculated = sorted.some((f) => f.calculatedArea != null);

  if (rows.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <p className="text-lg">{t("fields.addField")} →</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Toolbar: ownership filter + search + CSV export */}
      <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 flex-wrap">
        {ownershipOptions.length > 1 && (
          <>
            <span className="text-xs font-medium text-gray-500">{t("fields.filterOwnership")}:</span>
            <button
              onClick={() => setOwnershipFilter(null)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${activeOwnership == null ? "bg-green-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
            >
              {t("fields.filterAll")}
            </button>
            {ownershipOptions.map((pct) => (
              <button
                key={pct}
                onClick={() => setOwnershipFilter(activeOwnership === pct ? null : pct)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${activeOwnership === pct ? "bg-green-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}
              >
                {pct}%
              </button>
            ))}
          </>
        )}
        {(cropOptions.length > 1 || activeCrops.length > 0) && (
          <div className="sm:hidden">
            <CropFilter options={cropOptions} selected={activeCrops} onChange={setCropFilter} label={t("fields.crop")} variant="toolbar" />
          </div>
        )}
        <div className="ml-auto flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none sm:w-64">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400">
              <SearchIcon />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
              placeholder={t("fields.search")}
              aria-label={t("fields.search")}
              className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-green-500 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                title={t("fields.searchClear")}
                aria-label={t("fields.searchClear")}
              >
                <ClearIcon />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="shrink-0 flex items-center gap-1.5 px-3 py-1 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            <DownloadIcon />
            {t("fields.exportCsv")}
          </button>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden divide-y divide-gray-100">
        {sorted.length === 0 && (
          <p className="p-6 text-center text-sm text-gray-500">{query.trim() ? t("fields.noResults", { query }) : t("fields.noResultsFilter")}</p>
        )}
        {sorted.map((f, i) => (
          <div key={f.id} className="p-4 space-y-1 cursor-pointer hover:bg-green-50 transition-colors" onClick={() => router.push(`/${locale}/fields/${f.id}`)}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-gray-900">{f.name}</p>
                <p className="text-xs text-gray-500">
                  {f.kaek}
                  {f.atak && (
                    <span className="ml-2 text-gray-400">· {t("fields.atak")}: {f.atak}</span>
                  )}
                  {f.fieldNumber && (
                    <span className="ml-2 text-gray-400">· {t("fields.fieldNumber")}: {f.fieldNumber}</span>
                  )}
                </p>
              </div>
              <span className="text-xs text-gray-400">#{i + 1}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 text-sm text-gray-600">
              <span>{t("fields.officialArea")}: {fmt(f.officialArea)}</span>
              <span>{t("fields.calculatedArea")}: {fmt(f.calculatedArea)}</span>
              {f.ownershipPercentage != null && (
                <span>{t("fields.ownership")}: {f.ownershipPercentage}%</span>
              )}
            </div>
            {f.crop && (
              <p className="text-sm text-gray-600">{t("fields.crop")}: {locale.startsWith("el") ? f.crop.nameEl : f.crop.nameEn}</p>
            )}
            <p className="text-sm text-gray-600">
              {t("fields.leaseholder")}: {f.leaseholder?.name ?? t("fields.noLeaseholder")}
            </p>
            <div className="flex gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
              <Link
                href={`/${locale}/map?field=${f.id}`}
                className="text-xs text-blue-600 hover:underline"
              >
                {t("common.showOnMap")}
              </Link>
              {ktimatologioMapUrl(f.kaek) && (
                <a
                  href={ktimatologioMapUrl(f.kaek)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-teal-700 hover:underline"
                >
                  {t("common.showOnKtimatologio")}
                </a>
              )}
              <Link
                href={`/${locale}/fields/${f.id}`}
                className="text-xs text-green-600 hover:underline"
              >
                {t("common.edit")}
              </Link>
              <button
                onClick={() => handleDelete(f.id)}
                disabled={deleting === f.id}
                className="text-xs text-red-500 hover:underline disabled:opacity-50"
              >
                {t("common.delete")}
              </button>
            </div>
          </div>
        ))}
        {/* Mobile totals */}
        <div className="px-4 py-3 bg-green-50 border-t-2 border-green-200 grid grid-cols-2 gap-x-4 text-sm font-semibold text-gray-800">
          <span>{t("fields.officialArea")}: {fmt(totalOfficial)}</span>
          <span>{t("fields.calculatedArea")}: {hasAnyCalculated ? fmt(totalCalculated) : "—"}</span>
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-green-700 text-white text-left text-xs">
              <th className="px-4 py-3 font-semibold">{t("fields.fieldId")}</th>
              <th className="px-4 py-3 font-semibold">{t("fields.kaek")}</th>
              <th className="px-4 py-3 font-semibold">{t("fields.atak")}</th>
              <th className="px-4 py-3 font-semibold">
                <SortHeader label={t("fields.name")} col="name" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
              </th>
              <th className="px-4 py-3 font-semibold">{t("fields.fieldNumber")}</th>
              <th className="px-4 py-3 font-semibold text-right">
                <SortHeader label={t("fields.officialArea")} col="officialArea" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} right />
              </th>
              <th className="px-4 py-3 font-semibold text-right">
                <SortHeader label={t("fields.calculatedArea")} col="calculatedArea" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} right />
              </th>
              <th className="px-4 py-3 font-semibold text-right">{t("fields.ownership")}</th>
              <th className="px-4 py-3 font-semibold">
                {cropOptions.length > 1 || activeCrops.length > 0 ? (
                  <CropFilter options={cropOptions} selected={activeCrops} onChange={setCropFilter} label={t("fields.crop")} variant="header" />
                ) : (
                  t("fields.crop")
                )}
              </th>
              <th className="px-4 py-3 font-semibold">{t("fields.leaseholder")}</th>
              <th className="px-4 py-3 font-semibold">{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {sorted.length === 0 && (
              <tr data-empty-state>
                <td colSpan={COLUMN_COUNT} className="px-4 py-8 text-center text-gray-500">
                  {query.trim() ? t("fields.noResults", { query }) : t("fields.noResultsFilter")}
                </td>
              </tr>
            )}
            {sorted.map((f, i) => (
              <tr
                key={f.id}
                className={`hover:bg-green-50 transition-colors ${i % 2 === 1 ? "bg-gray-50/50" : ""}`}
              >
                <td className="px-4 py-3 text-gray-500 text-xs">{i + 1}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-700 select-all cursor-text">{f.kaek}</td>
                <td className="px-4 py-3 font-mono text-xs text-gray-700 select-all cursor-text">{f.atak ?? "—"}</td>
                <td className="px-4 py-3">
                  <Link
                    href={`/${locale}/fields/${f.id}`}
                    className="font-medium text-gray-900 hover:text-green-700 hover:underline"
                  >
                    {f.name}
                  </Link>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-gray-700">{f.fieldNumber ?? "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {fmt(f.officialArea)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {fmt(f.calculatedArea)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                  {f.ownershipPercentage != null ? `${f.ownershipPercentage}%` : "—"}
                </td>
                <td className="px-4 py-3 text-gray-600">
                  {f.crop ? cropName(f.crop) : (
                    <span className="text-gray-400 italic text-xs">{t("fields.noCrop")}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-600">
                  {f.leaseholder?.name ?? (
                    <span className="text-gray-400 italic">{t("fields.noLeaseholder")}</span>
                  )}
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/${locale}/map?field=${f.id}`}
                      className="text-blue-600 hover:text-blue-800 transition-colors"
                      title={t("common.showOnMap")}
                    >
                      <MapIcon />
                    </Link>
                    {ktimatologioMapUrl(f.kaek) && (
                      <a
                        href={ktimatologioMapUrl(f.kaek)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-700 hover:text-teal-900 transition-colors"
                        title={t("common.showOnKtimatologio")}
                        aria-label={t("common.showOnKtimatologio")}
                      >
                        <RegistryIcon />
                      </a>
                    )}
                    <Link
                      href={`/${locale}/fields/${f.id}`}
                      className="text-green-600 hover:text-green-800 transition-colors"
                      title={t("common.edit")}
                    >
                      <EditIcon />
                    </Link>
                    <button
                      onClick={() => handleDelete(f.id)}
                      disabled={deleting === f.id}
                      className="text-red-500 hover:text-red-700 transition-colors disabled:opacity-40"
                      title={t("common.delete")}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-green-50 border-t-2 border-green-200 text-sm font-semibold text-gray-800">
              <td className="px-4 py-3 text-xs text-gray-500" colSpan={5}>
                {t("fields.total")} ({sorted.length})
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{fmt(totalOfficial)}</td>
              <td className="px-4 py-3 text-right tabular-nums">
                {hasAnyCalculated ? fmt(totalCalculated) : "—"}
              </td>
              <td colSpan={4} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

const NO_CROP = "__none__";

interface CropFilterOption {
  id: string;
  label: string;
}

/**
 * Checkbox filter for the Crop column. Desktop: a button in the column header.
 * Mobile: the same control in the toolbar (the table header is hidden there).
 * No box ticked = all crops shown; ticked boxes are ORed.
 */
function CropFilter({
  options, selected, onChange, label, variant,
}: {
  options: CropFilterOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  label: string;
  variant: "header" | "toolbar";
}) {
  const t = useTranslations("fields");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  const active = selected.length > 0;
  const buttonClass =
    variant === "header"
      ? `flex items-center gap-1 transition-colors ${active ? "text-yellow-200" : "hover:text-green-200"}`
      : `flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${active ? "bg-green-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`;

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={t("filterCrop")}
        title={t("filterCrop")}
        className={buttonClass}
      >
        {label}
        <FilterIcon />
        {active && <span className="tabular-nums">({selected.length})</span>}
      </button>
      {open && (
        <div
          role="group"
          aria-label={t("filterCrop")}
          className={`absolute z-20 mt-2 w-56 max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg text-left font-normal normal-case text-sm text-gray-700 ${variant === "header" ? "right-0" : "left-0"}`}
        >
          {options.map((o) => (
            <label key={o.id} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-gray-50 cursor-pointer">
              <input
                type="checkbox"
                checked={selected.includes(o.id)}
                onChange={() => toggle(o.id)}
                className="accent-green-600"
              />
              <span className={o.id === NO_CROP ? "italic text-gray-500" : ""}>{o.label}</span>
            </label>
          ))}
          <div className="mt-1 border-t border-gray-100 pt-1">
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={!active}
              className="w-full rounded px-2 py-1.5 text-left text-xs font-medium text-green-700 hover:bg-green-50 disabled:text-gray-300 disabled:hover:bg-transparent"
            >
              {t("filterClear")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" />
    </svg>
  );
}

function SortHeader({
  label, col, sortKey, sortDir, onSort, right,
}: {
  label: string;
  col: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (k: SortKey) => void;
  right?: boolean;
}) {
  const active = sortKey === col;
  return (
    <button
      type="button"
      onClick={() => onSort(col)}
      className={`flex items-center gap-1 hover:text-green-200 transition-colors ${right ? "ml-auto" : ""}`}
    >
      {label}
      <span className="text-[10px] opacity-70">
        {active ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
      </span>
    </button>
  );
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </svg>
  );
}

function ClearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <path d="M12 15V3" />
    </svg>
  );
}

function RegistryIcon() {
  // Landmark with an external-link arrow: official registry, opens in a new tab
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 10l8-5 8 5" />
      <path d="M5 10v8M9 10v8M13 10v8M17 10v3" />
      <path d="M3 21h11" />
      <path d="M16 21l5-5M17 16h4v4" />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 20l-5.447-2.724A1 1 0 0 1 3 16.382V5.618a1 1 0 0 1 1.447-.894L9 7l6-3 5.447 2.724A1 1 0 0 1 21 7.618v10.764a1 1 0 0 1-1.447.894L15 17l-6 3z" />
      <path d="M9 7v13M15 4v13" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6M9 6V4h6v2" />
    </svg>
  );
}
