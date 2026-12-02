// Money page: pickers list most money first, a too-big amount switches account or warns, and tapping an account shows its entries.
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env: Record<string, string> = {};
for (const line of readFileSync(".env.test", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
  if (m) env[m[1]] = m[2];
}
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, opts);

async function owner(shopName: string, businessType: string | null) {
  const email = `shots-${randomUUID().slice(0, 8)}@test.local`;
  const password = "password123";
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  const c = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, opts);
  await c.auth.signInWithPassword({ email, password });
  const { data: shopId, error } = await c.rpc("create_shop", { p_shop_name: shopName, p_owner_name: "Aamer" });
  if (error) throw error;
  await admin.from("shops").update({ business_type: businessType }).eq("id", shopId);
  return { c, shopId: shopId as string, email, password };
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}



test("money page pickers and account detail", async ({ page }, info) => {
  test.setTimeout(300_000);
  const { c, shopId, email, password } = await owner("Kaaaz Demo Cafe", "csc");
  const branch = (await c.from("branches").insert({ shop_id: shopId, name: "Main branch" }).select("id").single()).data!.id;
  const ids: Record<string, string> = {};
  for (const [name, type, bal] of [["Cash drawer", "cash", 2997600], ["SBI", "bank", 7722700], ["AXIS BANK", "bank", 120200], ["AEPS MITRA", "wallet", 0]] as const) {
    ids[name] = (await c.from("accounts").insert({ shop_id: shopId, branch_id: branch, name, type }).select("id").single()).data!.id;
    if (bal) await c.rpc("post_opening_balance", { p_client_id: randomUUID(), p_account_id: ids[name], p_amount: bal });
  }
  await c.rpc("post_expense", { p_client_id: randomUUID(), p_branch_id: branch, p_account_id: ids["Cash drawer"], p_amount: 5000, p_note: "tea" });
  await c.rpc("post_transfer", { p_client_id: randomUUID(), p_from_account_id: ids["Cash drawer"], p_to_account_id: ids["SBI"], p_amount: 1000000, p_note: "deposit" });

  await login(page, email, password);
  await page.goto("/money");
  const from = page.getByLabel("Paid from");
  // Most money first.
  await expect(from.locator("option")).toHaveText([/^SBI/, /^Cash drawer/, /^AXIS BANK/, /^AEPS MITRA/]);
  await expect(from).toHaveValue(ids["Cash drawer"]);

  // More than the cash drawer has → switches to SBI.
  await page.getByLabel("Amount (₹)").fill("25000");
  await expect(from).toHaveValue(ids["SBI"]);
  await page.screenshot({ path: info.outputPath("1-auto-pick.png") });

  // More than any single account → warning.
  await page.getByLabel("Amount (₹)").fill("100000");
  await expect(page.getByText("No single account has ₹1,00,000.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("2-no-single.png") });

  // Picking a smaller one by hand → says it goes below zero.
  await page.getByLabel("Amount (₹)").fill("5000");
  await from.selectOption(ids["AXIS BANK"]);
  await expect(page.getByText("AXIS BANK has only ₹1,202.")).toBeVisible();

  // Tap an account → its entries.
  await page.getByRole("button", { name: /^Cash drawer,/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Expense")).toBeVisible();
  await expect(dialog.getByText(/to SBI/)).toBeVisible();
  await expect(dialog.getByText("−₹10,050.00")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Hide here" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("3-detail.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath("4-detail-phone.png") });
});
