import { createContext, type ReactNode, useCallback, useContext, useState } from 'react';

import { useAuth } from './auth';
import type { Membership } from './domain';
import { useResource } from './use-resource';

type Apartments = {
  memberships: Membership[];
  selected: Membership | null;
  select: (id: string) => void;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
};

const ApartmentContext = createContext<Apartments | null>(null);

export function ApartmentProvider({ children }: { children: ReactNode }) {
  const { request, user } = useAuth();
  const [selectedId, select] = useState<string | null>(null);
  const load = useCallback(() => request<{ memberships: Membership[] }>('/api/v1/me'), [request]);
  const { data, error, loading, reload } = useResource(user?.id ?? null, load);
  const memberships = data?.memberships ?? [];
  const selected = memberships.find(({ apartment }) => apartment.id === selectedId) ?? memberships[0] ?? null;
  return <ApartmentContext.Provider value={{ memberships, selected, select, loading, error, reload }}>{children}</ApartmentContext.Provider>;
}

export function useApartments(): Apartments {
  const context = useContext(ApartmentContext);
  if (!context) throw new Error('ApartmentProvider is required');
  return context;
}
