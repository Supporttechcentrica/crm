import type { Party } from "./types";
export type ProductFixture = {
  id: string;
  type: "product" | "service";
  name: string;
  sku: string;
  unit_id: string;
  hsn_sac_code_id: string;
  tax_rate_id: string | null;
  is_active: boolean;
  variants_count: number;
};

export const units = [
  { id: "unit-1", code: "PCS", name: "Pieces", symbol: "pcs", is_active: true },
  {
    id: "unit-2",
    code: "NOS",
    name: "Numbers",
    symbol: "nos",
    is_active: true,
  },
  { id: "unit-3", code: "BOX", name: "Box", symbol: "box", is_active: true },
];

export const hsnSacCodes = [
  {
    id: "code-h1",
    code: "9401",
    type: "hsn" as const,
    description: "Furniture",
    is_active: true,
  },
  {
    id: "code-h2",
    code: "8471",
    type: "hsn" as const,
    description: "Computing equipment",
    is_active: true,
  },
  {
    id: "code-s1",
    code: "998314",
    type: "sac" as const,
    description: "Information technology services",
    is_active: true,
  },
];

export const taxRates = [
  {
    id: "tax-1",
    name: "GST 5%",
    type: "gst" as const,
    rate: "5",
    is_active: true,
  },
  {
    id: "tax-2",
    name: "GST 18%",
    type: "gst" as const,
    rate: "18",
    is_active: true,
  },
  {
    id: "tax-3",
    name: "Exempt",
    type: "gst" as const,
    rate: "0",
    is_active: true,
  },
];

export const productFixtures: ProductFixture[] = Array.from(
  { length: 44 },
  (_, index) => ({
    id: `fake-item-${index + 1}`,
    type: index % 5 === 4 ? "service" : "product",
    name:
      index % 5 === 4
        ? `Sample Support Service ${index + 1}`
        : `Desk Lamp ${index + 1}`,
    sku: `ZZ-ITEM-${String(index + 1).padStart(3, "0")}`,
    unit_id: units[index % units.length].id,
    hsn_sac_code_id:
      index % 5 === 4 ? "code-s1" : index % 2 === 0 ? "code-h1" : "code-h2",
    tax_rate_id: taxRates[index % taxRates.length].id,
    is_active: index % 10 !== 9,
    variants_count: index % 4 === 0 ? 3 : 1,
  }),
);

export const states = [
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "07", name: "Delhi" },
  { code: "09", name: "Uttar Pradesh" },
];

export const partyFixtures: Party[] = Array.from({ length: 64 }, (_, index) => {
  const types = ["customer", "vendor", "both"] as const;
  const type = types[index % types.length];
  return {
    id: `fake-party-${index + 1}`,
    type,
    display_name:
      index === 0
        ? "Acme Retail"
        : `Sample ${type === "both" ? "Trade" : type === "customer" ? "Customer" : "Vendor"} Pvt Ltd ${String(index + 1).padStart(2, "0")}`,
    legal_name:
      index % 3 === 0
        ? `Sample ${type === "both" ? "Trade" : type === "customer" ? "Customer" : "Vendor"} Private Limited`
        : null,
    gstin: index % 4 === 0 ? `27AAAAA0000A1Z${index % 10}` : null,
    email: index % 5 === 0 ? `fake${index + 1}@example.test` : null,
    phone: index % 6 === 0 ? `98765${String(index).padStart(5, "0")}` : null,
    state_code: states[index % states.length].code,
    is_active: index % 9 !== 8,
    addresses: [],
  };
});
