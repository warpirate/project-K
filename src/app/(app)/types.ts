import type { Flow, Rule } from "@/lib/rules";

export interface ServiceOption {
  id: string;
  name: string;
  flow: Flow;
  category: string;
  aliases: string[];
  fee_rule: Rule | null;
  commission_rule: Rule | null;
  portal_cost_rule: Rule | null;
  /** Usual price in paise, filled in when picked. */
  price: number | null;
  /** False when the owner hid its tile from the New entry grid (search still finds it). */
  on_home?: boolean;
}

export interface AccountOption {
  id: string;
  name: string;
  type: "cash" | "wallet" | "bank";
  /** Money in it now, in paise (shown next to the name). */
  balance?: number;
}

export interface CustomerOption {
  id: string;
  name: string;
  phone: string | null;
}
