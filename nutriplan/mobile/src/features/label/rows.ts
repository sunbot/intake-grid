/**
 * Text recognition returns pieces with their position, and a label's columns often come back as separate pieces
 * ("Total Fat 8g" and "10%"). This puts pieces on the same row back together, top to bottom and left to right, so the
 * label reader sees one line per label row. Pure, tested.
 */
export type Frame = { top: number; left: number; width: number; height: number };
export type Point = { x: number; y: number };
/** cornerPoints, when given, are top-left, top-right, bottom-right, bottom-left in the text's own reading direction. */
export type Piece = { text: string; frame?: Frame | null; cornerPoints?: readonly Point[] | null };

/**
 * A label photographed sideways (or tilted) has its rows running across the picture at an angle, so "Calories" and its
 * "9" aren't at the same height in the picture. When every piece has corner points, the text's average direction is
 * measured and every piece is turned back to level before rows are found; otherwise the upright frames are used.
 */
export function levelled(pieces: Piece[]): Piece[] {
  const withCorners = pieces.filter((p) => p.text.trim() && p.cornerPoints?.length === 4);
  if (!withCorners.length || withCorners.length < pieces.filter((p) => p.text.trim()).length) return pieces;
  let sx = 0, sy = 0;
  for (const p of withCorners) {
    const [a, b] = p.cornerPoints!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    sx += (b.x - a.x) / len; sy += (b.y - a.y) / len;
  }
  const angle = Math.atan2(sy, sx);
  if (Math.abs(angle) < 0.02) return pieces; // already level
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return withCorners.map((p) => {
    const turned = p.cornerPoints!.map(({ x, y }) => ({ x: x * cos + y * sin, y: -x * sin + y * cos }));
    const xs = turned.map((q) => q.x), ys = turned.map((q) => q.y);
    const left = Math.min(...xs), top = Math.min(...ys);
    return { text: p.text, frame: { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top } };
  });
}

export function rowsFromPieces(input: Piece[]): string {
  const pieces = levelled(input);
  const placed = pieces.filter((p) => p.text.trim() && p.frame && p.frame.height > 0) as { text: string; frame: Frame }[];
  if (placed.length < pieces.filter((p) => p.text.trim()).length) {
    // Without positions there's nothing to align: keep the recogniser's own order.
    return pieces.map((p) => p.text.trim()).filter(Boolean).join('\n');
  }
  const sorted = [...placed].sort((a, b) => center(a.frame) - center(b.frame));
  const rows: { y: number; h: number; items: { text: string; frame: Frame }[] }[] = [];
  for (const p of sorted) {
    const row = rows.find((r) => Math.abs(r.y - center(p.frame)) <= Math.min(r.h, p.frame.height) * 0.5);
    if (row) { row.items.push(p); row.y = (row.y * (row.items.length - 1) + center(p.frame)) / row.items.length; }
    else rows.push({ y: center(p.frame), h: p.frame.height, items: [p] });
  }
  return rows
    .sort((a, b) => a.y - b.y)
    .map((r) => r.items.sort((a, b) => a.frame.left - b.frame.left).map((i) => i.text.trim()).join(' '))
    .join('\n');
}

const center = (f: Frame) => f.top + f.height / 2;
