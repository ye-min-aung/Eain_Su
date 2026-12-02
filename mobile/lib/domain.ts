export type Role = 'admin' | 'member' | 'guest';
export type Person = { id: string; displayName: string };
export type Apartment = { id: string; name: string; address: string | null; inviteCode: string; createdAt: string; updatedAt: string };
export type Membership = { apartment: Apartment; role: Role; joinedAt: string };
export type Member = { id: string; role: Role; user: Person; joinedAt: string };
export type ElectricityEvent = { id: string; apartmentId: string; status: 'online' | 'offline'; note: string | null; changedBy: Person; changedAt: string };
export type ElectricitySnapshot = { current: ElectricityEvent | null; items: ElectricityEvent[]; nextCursor: string | null };
export type Collection<T> = { items: T[] };

export function apartmentPath(id: string): `/api/v1/apartments/${string}` {
  return `/api/v1/apartments/${encodeURIComponent(id)}`;
}
