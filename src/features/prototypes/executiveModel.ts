import { addMoney, compareMoney } from "../../shared/lib/money";

export type ExecutivePeriod = "month" | "quarter" | "financial-year";
export type ExecutiveDelta = {
  direction: "up" | "down" | "steady";
  value: string;
};

export type ExecutiveTrendPoint = {
  label: string;
  billedSales: string;
  collections: string;
  billedHeight: number;
  collectionsHeight: number;
};

export type ExecutiveCustomer = {
  name: string;
  outstanding: string;
  barWidth: number;
};

export type ExecutiveChecklistStatus =
  "Not started" | "In progress" | "Ready for review" | "Filed (sample)";

export type ExecutiveChecklistItem = {
  name: string;
  status: ExecutiveChecklistStatus;
};

type ExecutivePeriodFixture = {
  trend: ExecutiveTrendPoint[];
  customers: ExecutiveCustomer[];
  payables: Array<{ name: string; amount: string }>;
  overdue: string;
  gstLiability: string;
  deltas: Record<
    | "billedSales"
    | "collections"
    | "receivables"
    | "payables"
    | "overdue"
    | "gstLiability",
    ExecutiveDelta
  >;
  checklist: ExecutiveChecklistItem[];
};

export type ExecutivePeriodData = {
  billedSales: string;
  collections: string;
  receivables: string;
  payables: string;
  overdue: string;
  gstLiability: string;
  trend: ExecutiveTrendPoint[];
  customers: ExecutiveCustomer[];
  checklist: ExecutiveChecklistItem[];
  deltas: ExecutivePeriodFixture["deltas"];
};

export const executivePeriods: Array<{
  value: ExecutivePeriod;
  label: string;
}> = [
  { value: "month", label: "This month" },
  { value: "quarter", label: "This quarter" },
  { value: "financial-year", label: "FY 2026-27" },
];

const periodFixtures: Record<ExecutivePeriod, ExecutivePeriodFixture> = {
  month: {
    trend: [
      {
        label: "Week 1",
        billedSales: "320000.00",
        collections: "230000.00",
        billedHeight: 34,
        collectionsHeight: 25,
      },
      {
        label: "Week 2",
        billedSales: "420000.00",
        collections: "400000.00",
        billedHeight: 45,
        collectionsHeight: 42,
      },
      {
        label: "Week 3",
        billedSales: "510000.00",
        collections: "350000.00",
        billedHeight: 54,
        collectionsHeight: 37,
      },
      {
        label: "Week 4",
        billedSales: "570450.75",
        collections: "456000.00",
        billedHeight: 60,
        collectionsHeight: 48,
      },
    ],
    customers: [
      { name: "Sample Customer C", outstanding: "300000.00", barWidth: 60 },
      { name: "Sample Customer B", outstanding: "500000.00", barWidth: 100 },
      { name: "Sample Customer E", outstanding: "420450.75", barWidth: 84 },
      { name: "Sample Customer D", outstanding: "300000.00", barWidth: 60 },
      { name: "Sample Customer A", outstanding: "300000.00", barWidth: 60 },
    ],
    payables: [
      { name: "Sample Supplier A", amount: "120000.00" },
      { name: "Sample Supplier B", amount: "98000.00" },
      { name: "Sample Supplier C", amount: "76400.00" },
    ],
    overdue: "345600.00",
    gstLiability: "74600.00",
    deltas: {
      billedSales: { direction: "up", value: "8.4%" },
      collections: { direction: "up", value: "5.6%" },
      receivables: { direction: "down", value: "2.1%" },
      payables: { direction: "down", value: "1.8%" },
      overdue: { direction: "down", value: "3.2%" },
      gstLiability: { direction: "steady", value: "0.4%" },
    },
    checklist: [
      { name: "GSTR-1", status: "Ready for review" },
      { name: "GSTR-3B", status: "In progress" },
      { name: "E-invoice reporting", status: "Not started" },
    ],
  },
  quarter: {
    trend: [
      {
        label: "Oct",
        billedSales: "5120000.00",
        collections: "4200000.00",
        billedHeight: 48,
        collectionsHeight: 39,
      },
      {
        label: "Nov",
        billedSales: "5840250.50",
        collections: "4600000.00",
        billedHeight: 55,
        collectionsHeight: 43,
      },
      {
        label: "Dec",
        billedSales: "6210000.00",
        collections: "5200000.00",
        billedHeight: 59,
        collectionsHeight: 49,
      },
    ],
    customers: [
      { name: "Sample Customer D", outstanding: "345600.00", barWidth: 58 },
      { name: "Sample Customer C", outstanding: "400000.00", barWidth: 67 },
      { name: "Sample Customer A", outstanding: "600000.00", barWidth: 100 },
      { name: "Sample Customer E", outstanding: "500000.00", barWidth: 83 },
      { name: "Sample Customer B", outstanding: "400000.00", barWidth: 67 },
    ],
    payables: [
      { name: "Sample Supplier A", amount: "820000.00" },
      { name: "Sample Supplier B", amount: "610000.00" },
      { name: "Sample Supplier C", amount: "395600.00" },
    ],
    overdue: "504210.25",
    gstLiability: "368450.50",
    deltas: {
      billedSales: { direction: "up", value: "6.2%" },
      collections: { direction: "up", value: "4.1%" },
      receivables: { direction: "up", value: "2.7%" },
      payables: { direction: "down", value: "1.3%" },
      overdue: { direction: "down", value: "0.8%" },
      gstLiability: { direction: "up", value: "3.4%" },
    },
    checklist: [
      { name: "GSTR-1", status: "Filed (sample)" },
      { name: "GSTR-3B", status: "Ready for review" },
      { name: "E-invoice reporting", status: "In progress" },
    ],
  },
  "financial-year": {
    trend: [
      {
        label: "Apr",
        billedSales: "3210000.00",
        collections: "2840000.00",
        billedHeight: 34,
        collectionsHeight: 30,
      },
      {
        label: "May",
        billedSales: "3440000.00",
        collections: "3020000.00",
        billedHeight: 36,
        collectionsHeight: 32,
      },
      {
        label: "Jun",
        billedSales: "3680000.00",
        collections: "3310000.00",
        billedHeight: 39,
        collectionsHeight: 35,
      },
      {
        label: "Jul",
        billedSales: "4100000.00",
        collections: "3720000.00",
        billedHeight: 43,
        collectionsHeight: 39,
      },
      {
        label: "Aug",
        billedSales: "4350000.00",
        collections: "3900000.00",
        billedHeight: 46,
        collectionsHeight: 41,
      },
      {
        label: "Sep",
        billedSales: "4560000.00",
        collections: "4100000.00",
        billedHeight: 48,
        collectionsHeight: 43,
      },
      {
        label: "Oct",
        billedSales: "5120000.00",
        collections: "4200000.00",
        billedHeight: 54,
        collectionsHeight: 44,
      },
      {
        label: "Nov",
        billedSales: "5840250.50",
        collections: "4600000.00",
        billedHeight: 62,
        collectionsHeight: 49,
      },
      {
        label: "Dec",
        billedSales: "6210000.00",
        collections: "5200000.00",
        billedHeight: 66,
        collectionsHeight: 55,
      },
      {
        label: "Jan",
        billedSales: "5600000.00",
        collections: "4800000.00",
        billedHeight: 59,
        collectionsHeight: 51,
      },
      {
        label: "Feb",
        billedSales: "5400000.00",
        collections: "4700000.00",
        billedHeight: 57,
        collectionsHeight: 50,
      },
      {
        label: "Mar",
        billedSales: "6200000.00",
        collections: "5500000.00",
        billedHeight: 66,
        collectionsHeight: 58,
      },
    ],
    customers: [
      { name: "Sample Customer E", outstanding: "1823456.78", barWidth: 86 },
      { name: "Sample Customer B", outstanding: "2100000.00", barWidth: 100 },
      { name: "Sample Customer D", outstanding: "1450000.00", barWidth: 69 },
      { name: "Sample Customer A", outstanding: "1987654.32", barWidth: 95 },
      { name: "Sample Customer C", outstanding: "1400000.00", barWidth: 67 },
    ],
    payables: [
      { name: "Sample Supplier A", amount: "2400000.00" },
      { name: "Sample Supplier B", amount: "1850000.00" },
      { name: "Sample Supplier C", amount: "1325000.00" },
    ],
    overdue: "2845678.90",
    gstLiability: "2167450.25",
    deltas: {
      billedSales: { direction: "up", value: "11.2%" },
      collections: { direction: "up", value: "9.6%" },
      receivables: { direction: "down", value: "4.5%" },
      payables: { direction: "up", value: "2.8%" },
      overdue: { direction: "down", value: "6.1%" },
      gstLiability: { direction: "up", value: "5.2%" },
    },
    checklist: [
      { name: "GSTR-1", status: "In progress" },
      { name: "GSTR-3B", status: "Not started" },
      { name: "E-invoice reporting", status: "Ready for review" },
    ],
  },
};

export function getExecutivePeriodData(
  period: ExecutivePeriod,
): ExecutivePeriodData {
  const fixture = periodFixtures[period];
  const customers = [...fixture.customers].sort(
    (left, right) =>
      compareMoney(right.outstanding, left.outstanding) ||
      left.name.localeCompare(right.name),
  );

  return {
    billedSales: addMoney(...fixture.trend.map((row) => row.billedSales)),
    collections: addMoney(...fixture.trend.map((row) => row.collections)),
    receivables: addMoney(...customers.map((customer) => customer.outstanding)),
    payables: addMoney(...fixture.payables.map((payable) => payable.amount)),
    overdue: fixture.overdue,
    gstLiability: fixture.gstLiability,
    trend: fixture.trend,
    customers,
    checklist: fixture.checklist,
    deltas: fixture.deltas,
  };
}
