// Does a plate's content fit a printer? Shared by the preview (placing the
// layout, Arrange) and the list of printers, so what one promises the other can do.
import type { Bed } from "./types";

/** An object's box on the plate, mm: front left corner, then width, depth, height. */
export type Box = { x: number; y: number; w: number; d: number; h: number };

/** What the preview shows. `bed`: the plate the boxes lie on. `by`: who places
 * it when slicing: `project` keeps the file's layout (moved by `placeOn`),
 * `middle` AirSlice puts one model there, `slicer` OrcaSlicer arranges it. */
export type Layout = { bed: Bed; by: "project" | "middle" | "slicer"; items: Box[] };

/** Space between arranged objects, mm. */
export const GAP = 6;

const sameCorner = (a: Bed, b: Bed) => a.exclude[0] === b.exclude[0] && a.exclude[1] === b.exclude[1];

function around(items: Box[]): Box {
  const [x, y] = [Math.min(...items.map((b) => b.x)), Math.min(...items.map((b) => b.y))];
  return { x, y, w: Math.max(...items.map((b) => b.x + b.w)) - x, d: Math.max(...items.map((b) => b.y + b.d)) - y, h: Math.max(...items.map((b) => b.h)) };
}

/** How far OrcaSlicer moves a project's layout when it's sliced for another
 * plate (`shrink_to_new_bed` in its CLI). Centred on a smaller plate, clear of
 * the corner the printer can't use if there's room; on a bigger one it keeps
 * its place from the middle. */
export function placeOn(from: Bed, to: Bed, layout: Box): [number, number] {
  if (to.width < from.width || to.depth < from.depth || to.height < from.height || (to.width === from.width && to.depth === from.depth && to.exclude[0] > 0 && !sameCorner(from, to))) {
    const middle = (size: number, plate: number, corner: number) => (size > plate - corner ? plate / 2 : (plate + corner) / 2);
    return [middle(layout.w, to.width, to.exclude[0]) - layout.x - layout.w / 2, middle(layout.d, to.depth, to.exclude[1]) - layout.y - layout.d / 2];
  }
  return [(to.width - from.width) / 2, (to.depth - from.depth) / 2];
}

/** Rows across the middle of the plate, deepest objects first, GAP apart.
 * Gives each object's new middle, and the depth they take together. */
export function arrangeOn<T extends { w: number; d: number }>(items: T[], bed: Bed): { placed: { item: T; cx: number; cy: number }[]; depth: number } {
  const rows: { items: T[]; w: number; d: number }[] = [];
  for (const it of [...items].sort((a, b) => b.d - a.d || b.w - a.w)) {
    const row = rows[rows.length - 1];
    if (row && row.w + GAP + it.w <= bed.width - 2 * GAP) {
      row.items.push(it);
      row.w += GAP + it.w;
      row.d = Math.max(row.d, it.d);
    } else rows.push({ items: [it], w: it.w, d: it.d });
  }
  const depth = rows.reduce((s, r) => s + r.d, 0) + GAP * (rows.length - 1);
  const placed: { item: T; cx: number; cy: number }[] = [];
  let top = bed.depth / 2 + depth / 2;
  for (const row of rows) {
    let x = bed.width / 2 - row.w / 2;
    for (const item of row.items) {
      placed.push({ item, cx: x + item.w / 2, cy: top - row.d / 2 });
      x += item.w + GAP;
    }
    top -= row.d + GAP;
  }
  return { placed, depth };
}

/** `fits` as laid out, `corner` when something then stands on the corner the
 * printer can't use (OrcaSlicer stops with "Object conflicts were detected"),
 * `arrange` once arranged, `fewer` when only some of it does, `big` when
 * nothing does as it lies now. */
export type Fit = "fits" | "corner" | "arrange" | "fewer" | "big";

export function fitOn(bed: Bed, { bed: from, by, items }: Layout): Fit {
  const [cw, cd] = bed.exclude;
  const inside = (b: Box) => b.w <= bed.width && b.d <= bed.depth && b.h <= bed.height;
  /** Something stands on the corner, once a project's layout is moved to this plate. */
  const onCorner = (from: Bed, boxes: Box[]) => {
    const [dx, dy] = by === "project" ? placeOn(from, bed, around(boxes)) : [(bed.width - from.width) / 2, (bed.depth - from.depth) / 2];
    return boxes.some((b) => b.x + dx < cw && b.y + dy < cd);
  };
  const all = around(items);
  if (inside(all)) {
    const corner = by === "slicer" ? all.w > bed.width - cw && all.d > bed.depth - cd : onCorner(from, items);
    return cw > 0 && corner ? "corner" : "fits";
  }
  const ok = items.filter(inside);
  if (!ok.length || items.length === 1) return "big";
  const { placed, depth } = arrangeOn(ok, bed);
  // Arranged on this plate, then sliced: the same move as for the layout above.
  const boxes = placed.map(({ item, cx, cy }) => ({ ...item, x: cx - item.w / 2, y: cy - item.d / 2 }));
  return ok.length === items.length && depth <= bed.depth && !(cw > 0 && onCorner({ ...from, width: bed.width, depth: bed.depth }, boxes)) ? "arrange" : "fewer";
}
