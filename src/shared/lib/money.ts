function toMinorUnits(value: string | number): bigint {
  const { coefficient, scale } = decimalParts(value);
  return roundRatioHalfUp(coefficient * 100n, 10n ** BigInt(scale));
}

function decimalParts(value: string | number): {
  coefficient: bigint;
  scale: number;
} {
  const text = String(value).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    throw new TypeError(`Invalid monetary amount: ${text}`);
  }

  const [, sign, whole, fraction = ""] = match;
  const coefficient = BigInt(`${whole}${fraction}`);
  return {
    coefficient: sign ? -coefficient : coefficient,
    scale: fraction.length,
  };
}

function roundRatioHalfUp(numerator: bigint, denominator: bigint): bigint {
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator < 0n ? -numerator : numerator;
  return sign * ((absolute + denominator / 2n) / denominator);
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

export function subtractMoney(
  left: string | number,
  right: string | number,
): string {
  return fromMinorUnits(toMinorUnits(left) - toMinorUnits(right));
}

export function multiplyMoney(
  left: string | number,
  right: string | number,
): string {
  const leftParts = decimalParts(left);
  const rightParts = decimalParts(right);
  const scale = leftParts.scale + rightParts.scale;
  return fromMinorUnits(
    roundRatioHalfUp(
      leftParts.coefficient * rightParts.coefficient * 100n,
      10n ** BigInt(scale),
    ),
  );
}

export function percentageOfMoney(
  amount: string | number,
  percentage: string | number,
): string {
  const amountParts = decimalParts(amount);
  const percentageParts = decimalParts(percentage);
  const scale = amountParts.scale + percentageParts.scale;
  return fromMinorUnits(
    roundRatioHalfUp(
      amountParts.coefficient * percentageParts.coefficient,
      10n ** BigInt(scale),
    ),
  );
}

export function compareMoney(
  left: string | number,
  right: string | number,
): -1 | 0 | 1 {
  const leftParts = decimalParts(left);
  const rightParts = decimalParts(right);
  const scale = Math.max(leftParts.scale, rightParts.scale);
  const leftValue =
    leftParts.coefficient * 10n ** BigInt(scale - leftParts.scale);
  const rightValue =
    rightParts.coefficient * 10n ** BigInt(scale - rightParts.scale);
  return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
}

export function splitMoneyInHalf(value: string | number): {
  first: string;
  second: string;
} {
  const total = toMinorUnits(value);
  const first = roundRatioHalfUp(total, 2n);
  return {
    first: fromMinorUnits(first),
    second: fromMinorUnits(total - first),
  };
}

export function roundMoneyToNearestRupee(value: string | number): string {
  const paise = toMinorUnits(value);
  const sign = paise < 0n ? -1n : 1n;
  const absolute = paise < 0n ? -paise : paise;
  return fromMinorUnits(sign * (((absolute + 50n) / 100n) * 100n));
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
