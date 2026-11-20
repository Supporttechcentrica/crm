import type { InvoiceStatus } from "./invoiceModel";

export type SampleCustomer = {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  billingAddress: string;
  shippingAddress: string;
};

export type SampleInvoice = {
  id: string;
  number: string;
  customerId: string;
  invoiceDate: string;
  dueDate: string;
  amount: string;
  balance: string;
  status: InvoiceStatus;
};

export const SAMPLE_SUPPLIER_GSTIN = "27SAMPLE0000A1Z5";
export const SAMPLE_SUPPLIER_STATE = SAMPLE_SUPPLIER_GSTIN.slice(0, 2);

export const sampleCustomers: SampleCustomer[] = [
  {
    id: "sample-customer-01",
    name: "Sample Customer One",
    gstin: "27SAMPLE0000A1Z5",
    stateCode: "27",
    billingAddress: "Sample Block A, Example Road, Mumbai, Maharashtra",
    shippingAddress: "Sample Warehouse 1, Example Road, Mumbai, Maharashtra",
  },
  {
    id: "sample-customer-02",
    name: "Demo Trading House",
    gstin: "29SAMPLE0000A1Z5",
    stateCode: "29",
    billingAddress: "Demo Building 2, Sample Street, Bengaluru, Karnataka",
    shippingAddress: "Demo Store 2, Sample Street, Bengaluru, Karnataka",
  },
  {
    id: "sample-customer-03",
    name: "Example Supplies Co",
    gstin: "07SAMPLE0000A1Z5",
    stateCode: "07",
    billingAddress: "Example Tower 3, Demo Avenue, New Delhi",
    shippingAddress: "Example Depot 3, Demo Avenue, New Delhi",
  },
  {
    id: "sample-customer-04",
    name: "Mock Goods Studio",
    gstin: "27SAMPLE0000A1Z5",
    stateCode: "27",
    billingAddress: "Mock Centre 4, Sample Lane, Pune, Maharashtra",
    shippingAddress: "Mock Unit 4, Sample Lane, Pune, Maharashtra",
  },
];

const invoiceAmounts = [
  "12500.00",
  "96600.00",
  "42800.00",
  "21000.50",
  "99999.99",
  "115000.75",
  "8420.00",
  "230000.00",
  "5600.25",
  "78000.00",
  "31050.00",
  "184500.00",
];
const invoiceStatuses: InvoiceStatus[] = ["draft", "issued", "cancelled"];

function dateOffset(days: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const sampleInvoices: SampleInvoice[] = Array.from(
  { length: 48 },
  (_, index) => {
    const amount = invoiceAmounts[index % invoiceAmounts.length];
    const status = invoiceStatuses[index % invoiceStatuses.length];
    const overdue = status === "issued" && index % 4 === 1;
    const partiallyPaid = status === "issued" && index % 5 === 1;

    return {
      id: `sample-invoice-${String(index + 1).padStart(3, "0")}`,
      number: `SAMPLE-${String(2048 + index).padStart(4, "0")}`,
      customerId: sampleCustomers[index % sampleCustomers.length].id,
      invoiceDate: dateOffset(-((index % 60) + 1)),
      dueDate: overdue ? dateOffset(-12) : dateOffset(15),
      amount,
      balance: partiallyPaid ? "4200.00" : amount,
      status,
    };
  },
);
