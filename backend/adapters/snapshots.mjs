export const LATEST_SNAPSHOT = 'SELECT * FROM snapshots ORDER BY captured_at DESC, slot DESC LIMIT 1';

export const SNAPSHOT_HISTORY = `
  WITH points AS (
    SELECT slot, ROW_NUMBER() OVER (
      PARTITION BY CAST(slot / ? AS INTEGER) ORDER BY captured_at DESC, slot DESC
    ) AS recency
    FROM snapshots WHERE captured_at BETWEEN ? AND ?
  )
  SELECT snapshots.* FROM snapshots JOIN points USING (slot) WHERE points.recency = 1
  ORDER BY captured_at, slot
`;

export const parseSnapshot = row => row && {
  capturedAt: row.captured_at, priceRevision: row.revision, data: JSON.parse(row.data),
};
