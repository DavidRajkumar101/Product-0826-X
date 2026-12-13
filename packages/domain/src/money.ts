/**
 * Money is always integer paise. Never float, never string arithmetic.
 * 1 rupee = 100 paise. 1 basis point (bps) = 1/100 of a percent.
 */

export type Paise = number;

const MAX_SAFE_PAISE = Number.MAX_SAFE_INTEGER;

export function assertPaise(value: number, label = "amount"): Paise {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer number of paise, received ${value}`);
  }
  if (Math.abs(value) > MAX_SAFE_PAISE) {
    throw new Error(`${label} exceeds safe integer range`);
  }
  return value;
}

/** 1234567 -> "₹12,345.67" */
export function formatINR(paise: Paise): string {
  const negative = paise < 0;
  const abs = Math.abs(assertPaise(paise));
  const rupees = Math.floor(abs / 100);
  const fraction = abs % 100;
  const grouped = rupees.toLocaleString("en-IN");
  const body = `${grouped}.${String(fraction).padStart(2, "0")}`;
  return `${negative ? "-" : ""}₹${body}`;
}

/** Rupee input (number or decimal string) to paise, rounding half-up. */
export function rupeesToPaise(rupees: number | string): Paise {
  // Audit fix D3: parse on the decimal-string representation so values like
  // 1.005 round half-up to 101 instead of suffering float drift (100).
  const text = String(rupees).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`invalid rupee value: ${rupees}`);
  const negative = text.startsWith("-");
  const [wholePart, fracPart = ""] = text.replace("-", "").split(".");
  const wholePaise = Number(wholePart) * 100;
  const fracDigits = (fracPart + "00").slice(0, 2);
  const fracPaise = Number(fracDigits);
  const extra = Number(fracPart[2] ?? "0") >= 5 ? 1 : 0; // half-up on the 3rd decimal
  const paise = wholePaise + fracPaise + extra;
  if (!Number.isSafeInteger(paise)) throw new Error(`invalid rupee value: ${rupees}`);
  return negative ? -paise : paise;
}

export function paiseToRupees(paise: Paise): number {
  return assertPaise(paise) / 100;
}

/** Percentage of an amount, given in basis points, rounded half-up. */
export function percentOf(amount: Paise, bps: number): Paise {
  if (!Number.isInteger(bps)) throw new Error(`bps must be an integer, received ${bps}`);
  assertPaise(amount);
  const raw = (amount * bps) / 10_000;
  return Math.round(raw);
}

export function sumPaise(values: Paise[]): Paise {
  return values.reduce((total, value) => total + assertPaise(value), 0);
}

/** Split a total into n parts without losing a paisa. */
export function splitPaise(total: Paise, parts: number): Paise[] {
  assertPaise(total);
  if (!Number.isInteger(parts) || parts <= 0) throw new Error("parts must be a positive integer");
  const base = Math.trunc(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < remainder ? 1 : 0));
}
