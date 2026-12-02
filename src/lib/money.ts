/** "1,23,456.78" → 12345678 paise. Returns null for empty, negative, non-numeric or >2 decimals. */
export function rupeesToPaise(input: string): number | null {
  const s = input.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

const fmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Balance for dropdowns and buttons: "₹9,778" (paise only when there are some). */
export function shortINR(paise: number): string {
  return formatINR(paise).replace(/.00$/, "");
}

/** Account name with its balance after it: "AXIS BANK · ₹3,000". */
export const withBalance = (name: string, paise: number | undefined) => (paise === undefined ? name : `${name} · ${shortINR(paise)}`);

/** 12345678 → "₹1,23,456.78"; negatives as "-₹198.00". */
export function formatINR(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  return `${sign}₹${fmt.format(Math.abs(paise) / 100)}`;
}

/** Most money first. */
export const byMoney = <T extends { balance: number }>(list: T[]): T[] => [...list].sort((a, b) => b.balance - a.balance);

/**
 * Account that can pay `paise`: the current one if it has enough, else cash if it has enough,
 * else the one with the most money that has enough. Null when no single account has that much.
 */
export function pickAccount<T extends { account_id: string; type: string; balance: number }>(
  list: T[],
  paise: number,
  current: string,
  skip?: string,
): string | null {
  const ok = list.filter((a) => a.account_id !== skip && a.balance >= paise);
  if (ok.some((a) => a.account_id === current)) return current;
  return (ok.find((a) => a.type === "cash") ?? byMoney(ok)[0])?.account_id ?? null;
}
