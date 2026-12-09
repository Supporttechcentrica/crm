const tableMonthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatFinanceTableDate(value: unknown): string {
  const text = String(value ?? "");
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return text || "—";

  const monthNumber = Number(match[2]);
  const dayNumber = Number(match[3]);
  const monthName = tableMonthNames[monthNumber - 1];
  if (
    !monthName ||
    dayNumber < 1 ||
    dayNumber >
      new Date(Date.UTC(Number(match[1]), monthNumber, 0)).getUTCDate()
  ) {
    return text;
  }

  return `${match[3]}-${monthName}-${match[1]}`;
}

export function formatFinanceDateTime(value: string): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";

  return `${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")} ${part("dayPeriod")} IST`;
}
