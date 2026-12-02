import { describe, it, expect } from "vitest";
import { rupeesToPaise, formatINR, byMoney, pickAccount } from "@/lib/money";

describe("rupeesToPaise", () => {
  it("parses whole and decimal rupees", () => {
    expect(rupeesToPaise("20")).toBe(2000);
    expect(rupeesToPaise("20.5")).toBe(2050);
    expect(rupeesToPaise("1,23,456.78")).toBe(12345678);
    expect(rupeesToPaise(" 0.05 ")).toBe(5);
  });
  it("rejects bad input", () => {
    expect(rupeesToPaise("")).toBeNull();
    expect(rupeesToPaise("abc")).toBeNull();
    expect(rupeesToPaise("1.234")).toBeNull();
    expect(rupeesToPaise("-5")).toBeNull();
  });
});

describe("formatINR", () => {
  it("uses Indian grouping and 2 decimals", () => {
    expect(formatINR(12345678)).toBe("₹1,23,456.78");
    expect(formatINR(2000)).toBe("₹20.00");
    expect(formatINR(-19800)).toBe("-₹198.00");
  });
});

describe("pickAccount", () => {
  const list = [
    { account_id: "cash", type: "cash", balance: 3000 },
    { account_id: "sbi", type: "bank", balance: 77000 },
    { account_id: "axis", type: "bank", balance: 12000 },
  ];
  it("keeps the current account when it has enough", () => expect(pickAccount(list, 10000, "axis")).toBe("axis"));
  it("prefers cash when cash has enough", () => expect(pickAccount(list, 2000, "missing")).toBe("cash"));
  it("else picks the one with most money", () => expect(pickAccount(list, 5000, "cash")).toBe("sbi"));
  it("never picks the skipped account", () => expect(pickAccount(list, 5000, "cash", "sbi")).toBe("axis"));
  it("null when no single account has that much", () => expect(pickAccount(list, 90000, "cash")).toBeNull());
  it("byMoney sorts most money first", () => expect(byMoney(list).map((a) => a.account_id)).toEqual(["sbi", "axis", "cash"]));
});
