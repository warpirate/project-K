"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpDown, ArrowUpWideNarrow, ChevronDown, ChevronRight, CircleDot, Eye, EyeOff, Power, Trash2, X } from "lucide-react";
import { formatINR } from "@/lib/money";
import { Banner, Button, cx } from "@/components/ui";
import { ACCOUNT_ICON, IconTile, KIND_ICON } from "@/components/icons";
import { createClient } from "@/lib/supabase/client";
import { useSubmit } from "@/lib/use-submit";

type Sort = "usual" | "high" | "low";
const SORT_KEY = "pk_money_sort";
const NEXT: Record<Sort, Sort> = { usual: "high", high: "low", low: "usual" };
const LABEL: Record<Sort, string> = { usual: "Usual order", high: "Most money first", low: "Least money first" };
const ICON = { usual: ArrowUpDown, high: ArrowDownWideNarrow, low: ArrowUpWideNarrow };

export interface MoneyRow {
  account_id: string;
  name: string;
  type: "cash" | "wallet" | "bank";
  typeLabel: string;
  balance: number;
  hidden: boolean;
}

/** Balances of the branch's accounts, with a sort button (remembered on this phone). Tap one to see its entries. */
export function AccountList({ rows, isOwner, today }: { rows: MoneyRow[]; isOwner: boolean; today: string }) {
  const [sort, setSort] = useState<Sort>("usual");
  const [showHidden, setShowHidden] = useState(false);
  const [open, setOpen] = useState<MoneyRow | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SORT_KEY) as Sort | null;
      if (saved && saved in NEXT) setSort(saved);
    } catch {}
  }, []);
  const change = () => {
    const next = NEXT[sort];
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {}
  };
  const sorted = sort === "usual" ? rows : [...rows].sort((a, b) => (sort === "high" ? b.balance - a.balance : a.balance - b.balance));
  const visible = sorted.filter((a) => !a.hidden);
  const hidden = sorted.filter((a) => a.hidden);
  const Icon = ICON[sort];

  const row = (a: MoneyRow) => (
    <li key={a.account_id}>
      <button
        type="button"
        onClick={() => setOpen(a)}
        aria-label={`${a.name}, ${formatINR(a.balance)}. Tap to see entries.`}
        className={cx("flex w-full items-center justify-between gap-3 rounded-lg py-3 text-left hover:bg-paper", a.hidden && "opacity-60")}
      >
        <div className="flex min-w-0 items-center gap-3">
          <IconTile icon={ACCOUNT_ICON[a.type]} tone={a.type === "cash" ? "accent" : "plain"} />
          <div className="min-w-0">
            <p className="truncate font-medium">{a.name}</p>
            <p className="text-xs text-ink-soft">{a.hidden ? `${a.typeLabel} · hidden` : a.typeLabel}</p>
          </div>
        </div>
        <span className="flex items-center gap-1">
          <span className={cx("money text-lg font-semibold", a.balance < 0 && "text-out")}>{formatINR(a.balance)}</span>
          <ChevronRight size={16} className="text-ink-soft" aria-hidden />
        </span>
      </button>
    </li>
  );

  return (
    <>
      {rows.length > 1 ? (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={change}
            aria-label={`Sort: ${LABEL[sort]}. Tap to change.`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rule-strong bg-raised px-3 text-sm font-medium text-ink hover:border-ink-soft"
          >
            <Icon size={16} aria-hidden /> {LABEL[sort]}
          </button>
        </div>
      ) : null}
      <ul className="mt-2 divide-y divide-rule">{visible.map(row)}</ul>
      {hidden.length ? (
        <div className="border-t border-rule">
          <button
            type="button"
            aria-expanded={showHidden}
            onClick={() => setShowHidden(!showHidden)}
            className="flex w-full items-center gap-2 py-2.5 text-left text-sm text-ink-soft hover:text-ink"
          >
            <EyeOff size={16} aria-hidden />
            <span className="flex-1">
              {hidden.length} hidden · <span className="money">{formatINR(hidden.reduce((s, a) => s + a.balance, 0))}</span>
            </span>
            <ChevronDown size={16} className={cx("transition", showHidden && "rotate-180")} aria-hidden />
          </button>
          {showHidden ? <ul className="divide-y divide-rule">{hidden.map(row)}</ul> : null}
        </div>
      ) : null}
      <AccountDetail account={open} isOwner={isOwner} today={today} onClose={() => setOpen(null)} />
    </>
  );
}

const KIND_TITLE: Record<string, string> = {
  service: "Service",
  expense: "Expense",
  transfer: "Money moved",
  udhaar_payment: "Udhaar paid back",
  udhaar_given: "Udhaar given",
  opening_balance: "Balance fix",
  reversal: "Reversal",
};

interface Entry {
  id: number;
  amount: number;
  title: string;
  kind: string;
  sub: string;
  date: string;
}

const timeIST = (iso: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
const dayLabel = (d: string, today: string) =>
  d === today ? "Today" : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

const LIMIT = 40;

/** One account: today's money in and out, its latest entries, and (owner) hide / turn off / delete. */
function AccountDetail({ account, isOwner, today, onClose }: { account: MoneyRow | null; isOwner: boolean; today: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, run, setError } = useSubmit();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [armed, setArmed] = useState<"off" | "delete" | null>(null);

  useEffect(() => {
    if (!account) return;
    dialog.current?.showModal();
    setEntries(null);
    setLoadError(undefined);
    setArmed(null);
    setError(undefined);
    let live = true;
    void createClient()
      .from("ledger_lines")
      .select("id, amount, transactions(kind, note, created_at, business_date, reversal_of, services(name), customers(name), ledger_lines(amount, account_id, accounts(name)))")
      .eq("account_id", account.account_id)
      .order("id", { ascending: false })
      .limit(LIMIT)
      .then(({ data, error: err }) => {
        if (!live) return;
        if (err) return setLoadError("Couldn't load entries. Check the internet and try again.");
        setEntries(
          (data ?? []).map((l) => {
            const t = l.transactions!;
            const amount = Number(l.amount);
            const kind = t.reversal_of ? "reversal" : t.kind;
            // For a move, name the other account: "to SBI" / "from Cash drawer".
            const other = t.kind === "transfer" ? t.ledger_lines?.find((x) => x.account_id && x.account_id !== account.account_id)?.accounts?.name : null;
            const sub = [
              timeIST(t.created_at),
              other ? `${amount < 0 ? "to" : "from"} ${other}` : null,
              t.customers?.name ?? null,
              t.note,
            ]
              .filter(Boolean)
              .join(" · ");
            return { id: l.id, amount, title: t.services?.name ?? KIND_TITLE[kind] ?? kind, kind, sub, date: t.business_date };
          }),
        );
      });
    return () => {
      live = false;
    };
  }, [account, setError]);

  if (!account) return <dialog ref={dialog} />;

  const todays = (entries ?? []).filter((e) => e.date === today);
  const inToday = todays.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
  const outToday = todays.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
  const close = () => dialog.current?.close();
  const act = async (call: () => PromiseLike<{ error: { message: string } | null }>, text: string) => {
    if (await run(call, text)) close();
  };
  const accounts = () => createClient().from("accounts");

  let lastDay = "";
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-rule bg-raised p-0 text-ink shadow-2xl"
    >
      <div className="flex flex-col">
        <div className="flex items-center gap-3 border-b border-rule px-5 py-4">
          <IconTile icon={ACCOUNT_ICON[account.type]} tone={account.type === "cash" ? "accent" : "plain"} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-2xl">{account.name}</h2>
            <p className="text-sm text-ink-soft">{account.typeLabel}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="inline-flex size-10 items-center justify-center rounded-full text-ink-soft hover:bg-paper hover:text-ink">
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 px-5 py-4 text-center">
          <div className="rounded-xl bg-paper px-2 py-2.5">
            <p className="text-xs text-ink-soft">Money now</p>
            <p className={cx("money font-semibold", account.balance < 0 && "text-out")}>{formatINR(account.balance)}</p>
          </div>
          <div className="rounded-xl bg-paper px-2 py-2.5">
            <p className="text-xs text-ink-soft">Came in today</p>
            <p className="money font-semibold text-in">{entries ? `+${formatINR(inToday)}` : "…"}</p>
          </div>
          <div className="rounded-xl bg-paper px-2 py-2.5">
            <p className="text-xs text-ink-soft">Went out today</p>
            <p className="money font-semibold text-out">{entries ? `−${formatINR(outToday)}` : "…"}</p>
          </div>
        </div>

        <div className="max-h-[22rem] overflow-y-auto border-t border-rule">
          {loadError ? (
            <p className="px-5 py-6 text-center text-out">{loadError}</p>
          ) : !entries ? (
            <p className="px-5 py-6 text-center text-ink-soft">Loading…</p>
          ) : entries.length === 0 ? (
            <p className="px-5 py-6 text-center text-ink-soft">No entries yet in this account.</p>
          ) : (
            <ul>
              {entries.map((e) => {
                const head = e.date !== lastDay ? dayLabel(e.date, today) : null;
                lastDay = e.date;
                return (
                  <li key={e.id}>
                    {head ? <p className="bg-paper px-5 py-1.5 text-xs font-medium tracking-wide text-ink-soft uppercase">{head}</p> : null}
                    <div className="flex items-center gap-3 px-5 py-2.5">
                      <IconTile icon={KIND_ICON[e.kind] ?? CircleDot} tone={e.amount > 0 ? "in" : "out"} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{e.title}</p>
                        <p className="truncate text-sm text-ink-soft">{e.sub}</p>
                      </div>
                      <span className={cx("money shrink-0 font-semibold", e.amount > 0 ? "text-in" : "text-out")}>
                        {e.amount > 0 ? "+" : "−"}
                        {formatINR(Math.abs(e.amount))}
                      </span>
                    </div>
                  </li>
                );
              })}
              {entries.length === LIMIT ? <li className="px-5 py-3 text-center text-xs text-ink-soft">Showing the last {LIMIT} entries.</li> : null}
            </ul>
          )}
        </div>

        {isOwner ? (
          <div className="flex flex-col gap-3 border-t border-rule px-5 py-4">
            {error ? <Banner>{error.replace(/₹(\d+(?:\.\d+)?)/, (_, r) => formatINR(Math.round(Number(r) * 100)))}</Banner> : null}
            {armed === "off" ? (
              <p className="text-sm text-ink-soft">Turned off accounts leave every list and picker. Turn it back on in Settings → Accounts.</p>
            ) : null}
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                className="px-2 text-sm"
                onClick={() => void act(() => accounts().update({ hidden: !account.hidden }).eq("id", account.account_id), account.hidden ? "Shown" : "Hidden")}
              >
                {account.hidden ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
                {account.hidden ? "Show here" : "Hide here"}
              </Button>
              <Button
                type="button"
                variant={armed === "off" ? "danger" : "secondary"}
                disabled={busy}
                className="px-2 text-sm"
                onClick={() => (armed === "off" ? void act(() => accounts().update({ active: false }).eq("id", account.account_id), "Turned off") : setArmed("off"))}
              >
                <Power size={16} aria-hidden /> {armed === "off" ? "Yes, turn off" : "Turn off"}
              </Button>
              <Button
                type="button"
                variant={armed === "delete" ? "danger" : "secondary"}
                disabled={busy}
                className={cx("px-2 text-sm", armed !== "delete" && "text-out hover:text-out")}
                onClick={() => (armed === "delete" ? void act(() => createClient().rpc("delete_account", { p_id: account.account_id }), "Deleted") : setArmed("delete"))}
              >
                <Trash2 size={16} aria-hidden /> {armed === "delete" ? "Yes, delete" : "Delete"}
              </Button>
            </div>
            <p className="text-xs text-ink-soft">
              Hide: not shown in this list, still used for entries and counted in totals. Delete only works at ₹0.
            </p>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
