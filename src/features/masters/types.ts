export type PartyType = "customer" | "vendor" | "both";

export type PartyAddress = {
  type?: "billing" | "shipping";
  name?: string | null;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state_code?: string | null;
  postal_code?: string | null;
  country?: string;
};

export type Party = {
  id: string;
  type: PartyType;
  customer_number?: string | null;
  vendor_number?: string | null;
  display_name: string;
  legal_name?: string | null;
  gstin?: string | null;
  email?: string | null;
  phone?: string | null;
  state_code?: string | null;
  is_active: boolean;
  addresses: PartyAddress[];
};

export type Variant = {
  id: string;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  attributes: Record<string, string>;
  is_default: boolean;
  is_active: boolean;
};
