# Intent: Crop filter on the fields table

**Status:** Implemented (v0.10.1), PR open
**Created:** 2026-12-21
**Area:** Land Owner — Fields table (`/fields`)

## Goal

On the Crop column of the fields table, a checkbox filter so the owner can show only the fields
that have one or more chosen crops.

## Desired behaviour

- **Desktop:** the "Καλλιέργεια" column header becomes a button with a funnel icon. Clicking it opens a
  small panel with one checkbox per crop and a "Καθαρισμός φίλτρου" (clear) action.
- **Mobile:** the table header is hidden, so the same control appears as a chip in the toolbar.
- **Options:** only the crops that appear in the owner's fields, sorted by name, plus
  "Χωρίς καλλιέργεια" when some fields have no crop. A crop type with no field (e.g. Βίκος when no
  field has it) is not listed. With an ownership filter on, only crops of those fields are listed
  (a crop already ticked stays listed so it can be unticked). Labels follow the UI language.
- **Matching:** no box ticked = all fields. Several boxes = any of them (OR).
- **Active state:** the header/chip shows the number of ticked crops, e.g. "Καλλιέργεια (2)".
- **Combines** with the ownership filter and the search (AND), keeps the sort.
- **Everything follows the filter:** desktop rows, mobile cards, footer totals and count, CSV export.
- **No results** with no search text: "Δεν υπάρχουν αγροτεμάχια με αυτά τα φίλτρα".
- The panel closes on a click outside or Esc. The filter is hidden when there is only one option.

## Decisions

- Client-side only, like the search and ownership filter; no API or DB change.
- Filters on the field's current crop (`Field.crop`), the one shown in the column; not crop history.
- A ticked crop that disappears from the table (last such field deleted) is ignored.
