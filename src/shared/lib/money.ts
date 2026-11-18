function toMinorUnits(value: string | number): bigint {
  const text = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    throw new TypeError(`Invalid monetary amount: ${text}`);
  }

  const [, sign, whole, fraction = ""] = match;
  const paise =
    BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"));
  const rounded =
    fraction.length > 2 && Number(fraction[2]) >= 5 ? paise + 1n : paise;
  return sign ? -rounded : rounded;
}

function fromMinorUnits(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  const rupees = absolute / 100n;
  const paise = String(absolute % 100n).padStart(2, "0");
  return `${sign}${rupees}.${paise}`;
}

function groupIndianDigits(value: string): string {
  if (value.length <= 3) {
    return value;
  }
  const lastThree = value.slice(-3);
  const remaining = value.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${remaining},${lastThree}`;
}

export function roundMoney(value: string | number): string {
  return fromMinorUnits(toMinorUnits(value));
}

export function addMoney(...values: Array<string | number>): string {
  return fromMinorUnits(
    values.reduce((total, value) => total + toMinorUnits(value), 0n),
  );
}

export function formatIndianRupees(value: string | number): string {
  const paise = toMinorUnits(value);
  const sign = paise < 0n ? "-" : "";
  const absolute = paise < 0n ? -paise : paise;
  const rupees = groupIndianDigits(String(absolute / 100n));
  const fraction = String(absolute % 100n).padStart(2, "0");
  return `${sign}₹ ${rupees}.${fraction}`;
}

export function formatIndianCompact(value: string | number): string {
  const paise = toMinorUnits(value);
  const absolute = paise < 0n ? -paise : paise;
  const crorePaise = 1_00_00_000n * 100n;
  const lakhPaise = 1_00_000n * 100n;
  const unit =
    absolute >= crorePaise
      ? { amount: crorePaise, suffix: "Cr" }
      : absolute >= lakhPaise
        ? { amount: lakhPaise, suffix: "L" }
        : undefined;

  if (!unit) {
    return formatIndianRupees(value);
  }

  const hundredths = (absolute * 100n + unit.amount / 2n) / unit.amount;
  const sign = paise < 0n ? "-" : "";
  return `${sign}₹ ${hundredths / 100n}.${String(hundredths % 100n).padStart(2, "0")}${unit.suffix}`;
}
