// Only aggregate maintenance information lives beyond the lifetime of a booking.
export async function privacyStatus(db) {
  return db.prepare('SELECT last_run,removed FROM privacy_runs WHERE slot=1').first();
}

const azores = new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores'});
export async function cleanExpiredReservations(db,scheduledTime) {
  const hour = 3600;
  const stamp = Math.floor(scheduledTime / 1000);
  const due = Math.floor((stamp - 2*hour) / 86400)*86400 + 2*hour;
  const last = await privacyStatus(db);
  if (last && last.last_run>=due) return;

  // Delete in bounded, atomic batches. D1 executes the statements in a single
  // transaction. The parent table stays unchanged until all children are gone.
  const day = azores.format(new Date(scheduledTime));
  const expired = `SELECT r.id FROM reservations r,service_settings s
    WHERE s.slot=1 AND s.retentionDays BETWEEN 1 AND 3650
    AND r.date < date(?, '-' || s.retentionDays || ' days')
    AND NOT EXISTS (SELECT 1 FROM privacy_runs WHERE slot=1 AND last_run>=?)
    ORDER BY r.date,r.id LIMIT 250`;
  let removed = 0;
  for (let batch=0;batch<6;batch++) {
    const children=['reservation_history','notification_outbox','gmail_outbox'].map(table=>
      db.prepare(`DELETE FROM ${table} WHERE reservation_id IN (${expired})`).bind(day,due));
    const results=await db.batch([...children,
      db.prepare(`DELETE FROM reservations WHERE id IN (${expired}) RETURNING 1 AS removed`).bind(day,due),
    ]);
    const count=results[children.length].results.length;
    removed+=count;
    if (count<250) {
      await db.prepare(`INSERT INTO privacy_runs(slot,last_run,removed) VALUES(1,?,?)
        ON CONFLICT(slot) DO UPDATE SET last_run=excluded.last_run,removed=excluded.removed
        WHERE privacy_runs.last_run<?`).bind(stamp,removed,due).run();
      return;
    }
  }
  // With a large backlog the next hourly run continues where this one stopped.
}
