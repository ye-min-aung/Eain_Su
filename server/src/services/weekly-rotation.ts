import { getPrisma } from '../db/client.js';

const day = 86_400_000;
const yangonOffset = 390 * 60_000;

export function rotationWeek(now: Date) {
  const local = new Date(now.getTime() + yangonOffset);
  local.setUTCHours(0, 0, 0, 0);
  const monday = local.getTime() - ((local.getUTCDay() + 6) % 7) * day - yangonOffset;
  return {
    startsAt: new Date(monday),
    dueAt: new Date(monday + 7 * day - 1),
    index: Math.floor((monday + yangonOffset) / (7 * day)),
  };
}

export async function rotateWeeklyChores(now: Date) {
  const { startsAt, dueAt, index } = rotationWeek(now);
  // A source chore stays editable. Occurrences keep their own completed status and history.
  return getPrisma().$executeRaw`
    INSERT INTO tasks (
      id, apartment_id, title, description, assigned_to_id, created_by_id,
      due_at, rotation_source_id, rotation_week, updated_at
    )
    SELECT UUID(), task.apartment_id, task.title, task.description, roster.user_id,
      task.created_by_id, ${dueAt}, task.id, ${startsAt}, ${now}
    FROM tasks AS task
    INNER JOIN (
      SELECT apartment_id, user_id,
        ROW_NUMBER() OVER (PARTITION BY apartment_id ORDER BY joined_at, id) AS position,
        COUNT(*) OVER (PARTITION BY apartment_id) AS size
      FROM apartment_members
      WHERE role IN ('admin', 'member')
    ) AS roster
      ON roster.apartment_id = task.apartment_id
      AND roster.position = MOD(${index} + CRC32(task.id), roster.size) + 1
    WHERE task.weekly_rotation = TRUE AND task.created_at < ${startsAt}
      AND NOT EXISTS (
        SELECT 1 FROM tasks AS occurrence
        WHERE occurrence.rotation_source_id = task.id AND occurrence.rotation_week = ${startsAt}
      )
    ON DUPLICATE KEY UPDATE rotation_week = tasks.rotation_week
  `;
}
