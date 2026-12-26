// Does a plate's content fit a printer? Shared by the preview's Arrange and
// the list of printers, so what one promises the other can do.

/** Millimetres: width, depth, height. */
export type Size = [number, number, number];
export type Volume = { width: number; depth: number; height: number };

/** Space between arranged objects, mm. */
export const GAP = 6;

/** Rows across the plate, deepest objects first, GAP apart. */
export function packRows<T extends { w: number; d: number }>(items: T[], bedWidth: number): { items: T[]; w: number; d: number }[] {
  const rows: { items: T[]; w: number; d: number }[] = [];
  for (const it of [...items].sort((a, b) => b.d - a.d || b.w - a.w)) {
    const row = rows[rows.length - 1];
    if (row && row.w + GAP + it.w <= bedWidth - 2 * GAP) {
      row.items.push(it);
      row.w += GAP + it.w;
      row.d = Math.max(row.d, it.d);
    } else rows.push({ items: [it], w: it.w, d: it.d });
  }
  return rows;
}

/** `fits` as laid out (OrcaSlicer centres the layout on a smaller plate),
 * `arrange` once arranged, `fewer` when only some of it does, `big` when
 * nothing does as it lies now. */
export type Fit = "fits" | "arrange" | "fewer" | "big";

export function fitOn(bed: Volume, layout: Size, items: Size[]): Fit {
  const inside = ([w, d, h]: Size) => w <= bed.width && d <= bed.depth && h <= bed.height;
  if (inside(layout)) return "fits";
  const ok = items.filter(inside);
  if (!ok.length) return "big";
  const rows = packRows(ok.map(([w, d]) => ({ w, d })), bed.width);
  const depth = rows.reduce((s, r) => s + r.d, 0) + GAP * (rows.length - 1);
  return ok.length === items.length && items.length > 1 && depth <= bed.depth ? "arrange" : items.length > 1 ? "fewer" : "big";
}
