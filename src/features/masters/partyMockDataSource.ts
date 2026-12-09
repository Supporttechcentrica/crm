import type {
  PartyDataSource,
  PartyListParams,
  PartyListResult,
  PartyMutationInput,
} from "./partyDataSource";
import { partySchema } from "../../shared/api/masterSchemas.mjs";
import type { Party } from "./types";

export const mockStates = [
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "07", name: "Delhi" },
  { code: "09", name: "Uttar Pradesh" },
];

function makeMockParties(): Party[] {
  const types = ["customer", "vendor", "both"] as const;
  return Array.from({ length: 64 }, (_, index) => ({
    id: `fake-party-${index + 1}`,
    type: types[index % types.length],
    customer_number:
      types[index % types.length] !== "vendor"
        ? `CUSTOMER-${String(index + 1).padStart(4, "0")}`
        : null,
    vendor_number:
      types[index % types.length] !== "customer"
        ? `VENDOR-${String(index + 1).padStart(4, "0")}`
        : null,
    display_name:
      index === 0
        ? "Acme Retail"
        : `Sample ${types[index % types.length]} Pvt Ltd ${String(index + 1).padStart(2, "0")}`,
    legal_name: index % 3 === 0 ? "Sample Private Limited" : null,
    gstin: index % 4 === 0 ? `27AAAAA0000A1Z${index % 10}` : null,
    email: index % 5 === 0 ? `fake${index + 1}@example.test` : null,
    phone: index % 6 === 0 ? `98765${String(index).padStart(5, "0")}` : null,
    state_code: mockStates[index % mockStates.length].code,
    is_active: index % 9 !== 8,
    addresses: [],
  }));
}

const MOCK_PARTIES_STORAGE_KEY = "finance-crm:mock-parties";

function loadMockParties(): Party[] {
  const stored = window.localStorage.getItem(MOCK_PARTIES_STORAGE_KEY);
  if (stored === null) return makeMockParties();

  let value: unknown;
  try {
    value = JSON.parse(stored) as unknown;
  } catch {
    throw new Error("Stored mock party data is invalid JSON.");
  }
  if (!Array.isArray(value)) {
    throw new Error("Stored mock party data must be an array.");
  }

  return value.map((item) => {
    const parsed = partySchema.safeParse(item);
    if (!parsed.success) {
      throw new Error(
        "Stored mock party data does not match the party schema.",
      );
    }
    return parsed.data as Party;
  });
}

let parties: Party[] = loadMockParties();

function persistMockParties(): void {
  window.localStorage.setItem(
    MOCK_PARTIES_STORAGE_KEY,
    JSON.stringify(parties),
  );
}

export function resetPartyMockData(): void {
  parties = makeMockParties();
  persistMockParties();
}

export class MockPartyDataSource implements PartyDataSource {
  async list(
    _companyId: string,
    params: PartyListParams,
  ): Promise<PartyListResult> {
    let rows = [...parties];
    if (params.q)
      rows = rows.filter((party) =>
        party.display_name.toLowerCase().startsWith(params.q!.toLowerCase()),
      );
    if (params.type) rows = rows.filter((party) => party.type === params.type);
    if (params.is_active !== undefined)
      rows = rows.filter((party) => party.is_active === params.is_active);
    if (params.sort) {
      const newestFirst = ["latest", "descending", "desc"].includes(
        params.sort,
      );
      rows.sort((left, right) => {
        const leftSequence = Number(left.id.match(/\d+$/)?.[0] ?? 0);
        const rightSequence = Number(right.id.match(/\d+$/)?.[0] ?? 0);
        return newestFirst
          ? rightSequence - leftSequence
          : leftSequence - rightSequence;
      });
    }
    const total = rows.length;
    const lastPage = Math.max(1, Math.ceil(total / params.per_page));
    const page = Math.min(params.page, lastPage);
    const start = (page - 1) * params.per_page;
    return {
      data: rows.slice(start, start + params.per_page),
      current_page: page,
      last_page: lastPage,
      per_page: params.per_page,
      total,
    };
  }

  async get(_companyId: string, id: string): Promise<Party> {
    const party = parties.find((item) => item.id === id);
    if (!party) throw new Error("404");
    return {
      ...party,
      addresses: party.addresses.map((address) => ({ ...address })),
    };
  }

  async create(_companyId: string, input: PartyMutationInput): Promise<Party> {
    const id = `mock-party-${parties.length + 1}`;
    const party: Party = {
      id,
      type: input.type,
      customer_number:
        input.type !== "vendor"
          ? `CUSTOMER-${String(parties.length + 1).padStart(4, "0")}`
          : null,
      vendor_number:
        input.type !== "customer"
          ? `VENDOR-${String(parties.length + 1).padStart(4, "0")}`
          : null,
      display_name: input.display_name,
      legal_name: input.legal_name ?? null,
      gstin: input.gstin ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      state_code: input.state_code ?? null,
      is_active: input.is_active ?? true,
      addresses: [],
      ...(input.type === "customer"
        ? {
            security_advance: input.security_advance
              ? {
                  ...input.security_advance,
                  id: `mock-security-advance-${parties.length + 1}`,
                  customer_id: id,
                }
              : null,
          }
        : {}),
    };
    parties = [party, ...parties];
    persistMockParties();
    return party;
  }

  async update(
    _companyId: string,
    id: string,
    input: Partial<PartyMutationInput>,
  ): Promise<Party> {
    const index = parties.findIndex((party) => party.id === id);
    if (index < 0) throw new Error("404");
    const current = parties[index];
    const { security_advance, ...partyInput } = input;
    const updated: Party = { ...current, ...partyInput };
    if (security_advance === null) {
      updated.security_advance = null;
    } else if (security_advance) {
      updated.security_advance = {
        ...security_advance,
        id:
          current.security_advance?.id ??
          `mock-security-advance-${parties.length + 1}`,
        customer_id: id,
      };
    }
    parties[index] = updated;
    persistMockParties();
    return parties[index];
  }

  async archive(_companyId: string, id: string): Promise<void> {
    await this.update(_companyId, id, { is_active: false });
  }

  async deleteCustomer(_companyId: string, id: string): Promise<void> {
    this.deleteRole(id, "customer");
  }

  async deleteVendor(_companyId: string, id: string): Promise<void> {
    this.deleteRole(id, "vendor");
  }

  private deleteRole(id: string, role: "customer" | "vendor"): void {
    const index = parties.findIndex((party) => party.id === id);
    if (index < 0) throw new Error("404");
    const party = parties[index];
    parties[index] =
      party.type === "both"
        ? role === "customer"
          ? { ...party, type: "vendor", customer_number: null }
          : { ...party, type: "customer", vendor_number: null }
        : { ...party, is_active: false };
    persistMockParties();
  }

  async restore(_companyId: string, id: string): Promise<Party> {
    return this.update(_companyId, id, { is_active: true });
  }
}
