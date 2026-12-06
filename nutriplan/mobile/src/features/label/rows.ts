/**
 * Text recognition returns pieces with their position, and a label's columns often come back as separate pieces
 * ("Total Fat 8g" and "10%"). This puts pieces on the same row back together, top to bottom and left to right, so the
 * label reader sees one line per label row. Pure, tested.
 */
export type Frame = { top: number; left: number; width: number; height: number };
export type Piece = { text: string; frame?: Frame | null };

export function rowsFromPieces(pieces: Piece[]): string {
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
