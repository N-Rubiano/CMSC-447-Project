/**
 * Compute CAD grid reference (A-1 through H-6) from 0..100 percentage coordinates.
 */
export function computeGridLocation(xPct, yPct) {
  const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const rows = ['1', '2', '3', '4', '5', '6'];
  const nx = Math.min(Math.max(Number(xPct) || 0, 0), 100);
  const ny = Math.min(Math.max(Number(yPct) || 0, 0), 100);
  const colIdx = Math.min(Math.floor((nx / 100) * cols.length), cols.length - 1);
  const rowIdx = Math.min(Math.floor((ny / 100) * rows.length), rows.length - 1);
  return `${cols[Math.max(colIdx, 0)]}-${rows[Math.max(rowIdx, 0)]}`;
}
