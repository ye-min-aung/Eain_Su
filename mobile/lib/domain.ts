export type Role = 'admin' | 'member' | 'guest';
export type Person = { id: string; displayName: string };
export type Apartment = { id: string; name: string; address: string | null; inviteCode: string; createdAt: string; updatedAt: string };
export type Membership = { apartment: Apartment; role: Role; joinedAt: string };
export type Member = { id: string; role: Role; user: Person; joinedAt: string };
export type ElectricityEvent = { id: string; apartmentId: string; status: 'online' | 'offline'; note: string | null; changedBy: Person; changedAt: string };
export type ElectricitySnapshot = { current: ElectricityEvent | null; items: ElectricityEvent[]; nextCursor: string | null };
export type Collection<T> = { items: T[] };
export type Task = {
  id: string; apartmentId: string; title: string; description: string | null;
  status: 'pending' | 'completed'; dueAt: string | null; completedAt: string | null;
  weeklyRotation?: boolean; rotationSourceId?: string | null;
  assignedTo: Person | null; createdBy: Person; createdAt: string; updatedAt: string;
};

export function apartmentPath(id: string): `/api/v1/apartments/${string}` {
  return `/api/v1/apartments/${encodeURIComponent(id)}`;
}

const yangonTimeZone = 'Asia/Yangon';
const displayDate = new Intl.DateTimeFormat('en', { timeZone: yangonTimeZone, dateStyle: 'medium' });
const isoDate = new Intl.DateTimeFormat('en', { timeZone: yangonTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' });

export function formatYangonDate(timestamp: string, mode: 'display' | 'iso' = 'display'): string {
  const date = new Date(timestamp);
  if (mode === 'display') return displayDate.format(date);
  const parts = new Map(isoDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

export function parseYangonDate(raw: string, endOfDay = false): string | null {
  const day = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 1000 || date.toISOString().slice(0, 10) !== day) return null;
  return `${day}T${endOfDay ? '23:59:59' : '00:00:00'}+06:30`;
}
