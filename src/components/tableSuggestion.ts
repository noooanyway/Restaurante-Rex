import type { RoomTable } from './TableAgenda';

export const cellKey = (x: number, y: number) => y * 12 + x;

// Place saved positions first. An extra table must not hide one already moved into its default cell.
export function positions(tables: RoomTable[]) {
  const cells = new Map<number, RoomTable>();
  const remaining: RoomTable[] = [];
  for (const table of tables) {
    const { x, y } = table;
    if (x != null && y != null && !cells.has(cellKey(x, y))) cells.set(cellKey(x, y), table);
    else remaining.push(table);
  }
  for (const table of remaining) {
    let index = table.id - 1;
    const cell = (i: number) => i < 48 ? cellKey(i % 4, Math.floor(i / 4)) : cellKey(4 + (i - 48) % 8, Math.floor((i - 48) / 8));
    if (index >= 144 || cells.has(cell(index))) index = 0;
    while (index < 144 && cells.has(cell(index))) index++;
    if (index < 144) cells.set(cell(index), table);
  }
  return cells;
}

function distances(tables: RoomTable[]) {
  const byId = new Map<number, number>();
  positions(tables).forEach((table, cell) => byId.set(table.id, cell));
  return (a: number, b: number) => {
    const start = byId.get(a), end = byId.get(b);
    if (start === undefined || end === undefined) return 24;
    return Math.abs(start % 12 - end % 12) + Math.abs(Math.floor(start / 12) - Math.floor(end / 12));
  };
}

// Every table must be reachable through a shared side, not just a corner.
export function together(tables: RoomTable[], ids: number[]) {
  if (ids.length < 2) return true;
  const distance = distances(tables);
  const reached = new Set([ids[0]]);
  for (const id of reached) {
    for (const other of ids) if (distance(id, other) === 1) reached.add(other);
  }
  return reached.size === ids.length;
}

const better = (score: number[], best?: number[]) => {
  if (!best) return true;
  const different = score.findIndex((value, i) => value !== best[i]);
  return different >= 0 && score[different] < best[different];
};

// The caller supplies availability for the entire visit. Keep the full floor
// for distance calculations, even when some of its tables cannot be assigned.
export function suggestTables(tables: RoomTable[], availableIds: number[], people: number, preferred: number[] = [], alternative = false) {
  const free = new Set(availableIds), keep = new Set(preferred);
  const pool = tables.filter(t => free.has(t.id)).sort((a,b) => b.seats - a.seats || a.id - b.id);
  let minimum = 0, places = 0;
  while (places < people && minimum < pool.length) places += pool[minimum++].seats;
  if (places < people || !minimum) return [];

  const distance = distances(tables);
  let best: number[] | undefined;
  let result: number[] = [];
  // Grow one compact group from each possible starting table. This bounds
  // the search even if the owner adds many more tables to the floor.
  for (const first of pool) {
    const remaining = pool.slice();
    const ids: number[] = [];
    let needed = people, gaps = 0, spread = 0, changes = 0;
    while (ids.length < minimum) {
      // Only accept a neighbour if the largest remaining tables can still
      // seat the rest of the party in the minimum number of tables.
      const slots = minimum - ids.length;
      const threshold = needed - remaining.slice(0, slots - 1).reduce((sum,t) => sum + t.seats, 0);
      let choice: RoomTable | undefined, score: number[] | undefined;
      for (const candidate of remaining) {
        if (candidate.seats < threshold || (!ids.length && candidate !== first)) continue;
        const distances = ids.map(id => distance(id, candidate.id));
        const rank = [ids.length ? Math.min(...distances) : 0, distances.reduce((a,b) => a+b, 0),
          candidate.seats, keep.has(candidate.id) ? 0 : 1, candidate.id];
        if (better(rank, score)) { choice = candidate; score = rank; }
      }
      if (!choice || !score) break;
      ids.push(choice.id);
      remaining.splice(remaining.indexOf(choice), 1);
      needed -= choice.seats;
      gaps += Math.max(0, score[0] - 1);
      spread += score[1];
      changes += score[3];
    }
    if (needed > 0 || (alternative && !changes)) continue;
    const rank = [gaps, -needed, spread, changes];
    if (better(rank, best)) { best = rank; result = ids.sort((a,b) => a-b); }
  }
  return result;
}
