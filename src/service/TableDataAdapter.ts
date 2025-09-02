// A thin, explicit adapter between arbitrary incoming customer JSON and the table-friendly shape
// Goals:
// - Centralize mapping for maintainability
// - Provide defaults and type guards
// - Be resilient to field name changes and optional data
// - Keep NetworkGraph working by attaching `network` consistently

export type RawCustomer = any; // incoming JSON (unknown/variable)

export interface TableCustomer {
  id: number | string;
  name: string;
  country: { code: string; name: string };
  representative: { name: string; image: string };
  date: Date;
  balance: number;
  status: string;
  activity: number;
  verified: boolean;
  // Optional richer data used by the graph and details
  relationsOut?: number[] | string[];
  relationsIn?: number[] | string[];
  network?: { edges: Array<{ sourceId: number|string; targetId: number|string; type?: string; weight?: number; since?: string; context?: string }>} ;
  profile?: { role?: string; department?: string };
  company?: string;
}

export interface ColumnDef<K extends keyof TableCustomer = keyof TableCustomer> {
  key: K | string;
  label: string;
  // optional accessor if value must be computed/transformed for display
  accessor?: (row: TableCustomer) => unknown;
}

// Heuristics to extract a country subobject
function toCountry(raw: any): { code: string; name: string } {
  if (raw && typeof raw === 'object') {
    const code = raw.code || raw.isoCode || raw.countryCode || 'us';
    const name = raw.name || raw.label || raw.country || 'United States';
    return { code: String(code).toLowerCase(), name: String(name) };
  }
  return { code: 'us', name: 'United States' };
}

// Heuristics to extract a representative subobject
function toRep(raw: any): { name: string; image: string } {
  if (raw && typeof raw === 'object') {
    const name = raw.name || raw.fullName || raw.displayName || 'Agent';
    const image = raw.image || raw.avatar || 'amyelsner.png';
    return { name: String(name), image: String(image) };
  }
  // Some datasets provide separate fields
  if (typeof raw === 'string') {
    return { name: raw, image: 'amyelsner.png' };
  }
  return { name: 'Agent', image: 'amyelsner.png' };
}

function toDate(val: any): Date {
  if (val instanceof Date) return val;
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date() : d;
}

function toNumber(val: any, fallback = 0): number {
  const n = typeof val === 'string' ? Number(val) : val;
  return typeof n === 'number' && !isNaN(n) ? n : fallback;
}

function toBoolean(val: any, fallback = false): boolean {
  if (typeof val === 'boolean') return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  return fallback;
}

// Main adapter: map RawCustomer to TableCustomer with sensible defaults
export function adaptCustomers(rawList: RawCustomer[]): TableCustomer[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((r, idx) => {
    // id
    const id = r.id ?? r.ID ?? r._id ?? idx;

    // name
    const name = r.name ?? r.fullName ?? r.displayName ?? `Customer ${idx + 1}`;

    // country
    const country = toCountry(r.country ?? r.location ?? r.geo);

    // representative/agent
    const representative = toRep(r.representative ?? r.agent ?? r.owner);

    // date
    const date = toDate(r.date ?? r.createdAt ?? r.updatedAt ?? Date.now());

    // numeric fields
    const balance = toNumber(r.balance ?? r.revenue ?? r.amount ?? 0);
    const activity = Math.max(0, Math.min(100, toNumber(r.activity ?? r.score ?? r.health ?? 0)));

    // status
    const status = String(r.status ?? r.stage ?? r.state ?? 'new');

    // boolean
    const verified = toBoolean(r.verified ?? r.isVerified ?? r.active ?? false);

    // pass-throughs used by the graph/details if present
    const relationsOut = r.relationsOut;
    const relationsIn = r.relationsIn;
    const network = r.network;
    const profile = r.profile;
    const company = r.company ?? r.org ?? r.organization;

    const row: TableCustomer = {
      id, name, country, representative, date, balance, status, activity, verified,
      relationsOut, relationsIn, network, profile, company
    };
    return row;
  });
}

// Column registry: central place to define and expose columns available to the table
export const DefaultColumns: ColumnDef[] = [
  { key: 'name', label: 'Name' },
  { key: 'country', label: 'Country' },
  { key: 'representative', label: 'Agent' },
  { key: 'date', label: 'Date' },
  { key: 'balance', label: 'Balance' },
  { key: 'status', label: 'Status' },
  { key: 'activity', label: 'Activity' },
  { key: 'verified', label: 'Verified' },
];

// Helper to get a stable default set (can evolve over time)
export function getDefaultVisibleColumns(): string[] {
  return ['name', 'country', 'representative', 'date', 'status'];
}
