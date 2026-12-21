import { create } from 'zustand';

// Recordings list filters. They live here (not in the page) so they survive navigating away and back.
interface AppState {
  searchQuery: string;
  /** Comma-separated statuses, '' = all (the API accepts a list). */
  statusFilter: string;
  /** Tag filter tokens: "12" = one tag, "f:12" = folder 12 and its children (see lib/tags.ts). */
  tagFilter: string[];
  tagFilterMode: 'or' | 'and';
  /** Contact ids: recordings where all of them took part. */
  contactFilter: number[];
  dateFrom: string;
  dateTo: string;
  sortBy: string;
  sortOrder: 'asc' | 'desc';

  setSearchQuery: (query: string) => void;
  setStatusFilter: (status: string) => void;
  setTagFilter: (tags: string[]) => void;
  setTagFilterMode: (mode: 'or' | 'and') => void;
  setContactFilter: (ids: number[]) => void;
  /** Every recording with this person: the other filters are cleared. */
  showContactRecordings: (id: number) => void;
  setDateFrom: (date: string) => void;
  setDateTo: (date: string) => void;
  setSortBy: (by: string) => void;
  setSortOrder: (order: 'asc' | 'desc') => void;
}

export const useAppStore = create<AppState>((set) => ({
  searchQuery: '',
  statusFilter: '',
  tagFilter: [],
  tagFilterMode: 'or',
  contactFilter: [],
  dateFrom: '',
  dateTo: '',
  sortBy: 'recorded_at',
  sortOrder: 'desc',

  setSearchQuery: (query) => set({ searchQuery: query }),
  setStatusFilter: (status) => set({ statusFilter: status }),
  setTagFilter: (tags) => set({ tagFilter: tags }),
  setTagFilterMode: (mode) => set({ tagFilterMode: mode }),
  setContactFilter: (ids) => set({ contactFilter: ids }),
  showContactRecordings: (id) =>
    set({ contactFilter: [id], searchQuery: '', statusFilter: '', tagFilter: [], dateFrom: '', dateTo: '' }),
  setDateFrom: (date) => set({ dateFrom: date }),
  setDateTo: (date) => set({ dateTo: date }),
  setSortBy: (by) => set({ sortBy: by }),
  setSortOrder: (order) => set({ sortOrder: order }),
}));
