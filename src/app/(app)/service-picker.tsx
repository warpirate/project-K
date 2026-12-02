"use client";

import { Command } from "cmdk";
import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Minus, Pencil, Plus, Search, X } from "lucide-react";
import { searchServices, shouldOfferCreate } from "@/lib/services";
import { ServiceGlyph } from "@/components/icons";
import { Banner, Button, cx } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import type { ServiceOption } from "./types";

/** Desktop (mouse) only: focusing on a phone pops the keyboard over the tiles. */
const canAutoFocus = () => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

const onHome = (s: ServiceOption) => s.on_home !== false;

/**
 * Every service as a big picture tile (like a portal's service grid), with a search box on top.
 * Typing filters the tiles; when nothing starts with what was typed, the last tile offers to create it.
 * Tiles the owner hid stay out of the grid but still come up when searched.
 */
export function ServicePicker({
  services,
  onPick,
  onCreate,
  inputRef,
  placeholder,
  canEdit = false,
  onTilesSaved,
}: {
  services: ServiceOption[];
  onPick: (s: ServiceOption) => void;
  onCreate: (name: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  placeholder?: string;
  /** Owner: show the "Edit tiles" button. */
  canEdit?: boolean;
  /** Called after Save with each changed service's new on_home value. */
  onTilesSaved?: (changes: Record<string, boolean>) => void;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const matches = useMemo(() => searchServices(services, query), [services, query]);
  const shown = query.trim() ? matches : matches.filter(onHome);
  const canCreate = shouldOfferCreate(services, query);
  const hiddenCount = services.filter((s) => !onHome(s)).length;

  useEffect(() => {
    if (canAutoFocus()) inputRef?.current?.focus();
  }, [inputRef]);

  if (editing) {
    return (
      <TileEditor
        services={services}
        onDone={(changes) => {
          if (changes) onTilesSaved?.(changes);
          setEditing(false);
          setQuery("");
        }}
      />
    );
  }

  return (
    <Command shouldFilter={false} loop label="Service">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border-2 border-rule-strong bg-raised px-3 focus-within:border-accent">
          <Search size={18} className="shrink-0 text-ink-soft" aria-hidden />
          <Command.Input
            ref={inputRef}
            value={query}
            onValueChange={setQuery}
            placeholder={placeholder ? `Search: ${placeholder}` : "Search what you sell…"}
            className="min-h-12 w-full bg-transparent text-[17px] text-ink placeholder:text-ink-soft/70 focus:outline-none"
          />
          {query ? (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")} className="p-1 text-ink-soft hover:text-ink">
              <X size={18} />
            </button>
          ) : null}
        </div>
        {canEdit && services.length ? (
          <Button type="button" variant="secondary" className="min-h-12 shrink-0 px-3" onClick={() => setEditing(true)} aria-label="Edit tiles">
            <Pencil size={16} aria-hidden /> <span className="hidden sm:inline">Edit tiles</span>
          </Button>
        ) : null}
      </div>
      <Command.List className="mt-3">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {shown.map((s) => (
            <Command.Item
              key={s.id}
              value={s.id}
              onSelect={() => {
                onPick(s);
                setQuery("");
              }}
              className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-rule px-1.5 py-2.5 text-center transition hover:border-accent data-[selected=true]:border-accent data-[selected=true]:bg-accent-soft"
            >
              <ServiceGlyph name={s.name} flow={s.flow} size="lg" />
              <span className="line-clamp-2 text-[13px] leading-tight font-medium">{s.name}</span>
            </Command.Item>
          ))}
          {canCreate ? (
            <Command.Item
              value="__create__"
              onSelect={() => onCreate(query.trim())}
              className="col-span-3 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-rule-strong px-3 text-accent data-[selected=true]:bg-accent-soft sm:col-span-4"
            >
              <Plus size={16} />
              <span>
                Create <strong>“{query.trim()}”</strong> as a new service
              </span>
            </Command.Item>
          ) : null}
        </div>
        {shown.length === 0 && !canCreate ? (
          <p className="py-6 text-center text-sm text-ink-soft">
            {query.trim() ? "No service found." : "All tiles are hidden. Search above, or tap Edit tiles."}
          </p>
        ) : null}
        {!query.trim() && hiddenCount > 0 ? (
          <p className="mt-2 text-center text-xs text-ink-soft">
            {hiddenCount} hidden {hiddenCount === 1 ? "tile" : "tiles"} · search to find {hiddenCount === 1 ? "it" : "them"}
          </p>
        ) : null}
      </Command.List>
    </Command>
  );
}

/** Owner taps tiles to move them between "on home screen" and "hidden", then saves all at once. */
function TileEditor({ services, onDone }: { services: ServiceOption[]; onDone: (changes: Record<string, boolean> | null) => void }) {
  const [draft, setDraft] = useState<Record<string, boolean>>(() => Object.fromEntries(services.map((s) => [s.id, onHome(s)])));
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const list = searchServices(services, query);
  const on = list.filter((s) => draft[s.id]);
  const off = list.filter((s) => !draft[s.id]);
  const changed = services.filter((s) => draft[s.id] !== onHome(s));
  const setMany = (items: ServiceOption[], value: boolean) => setDraft((d) => ({ ...d, ...Object.fromEntries(items.map((s) => [s.id, value])) }));

  const save = async () => {
    if (!changed.length) return onDone(null);
    setBusy(true);
    setError(undefined);
    const show = changed.filter((s) => draft[s.id]).map((s) => s.id);
    const hide = changed.filter((s) => !draft[s.id]).map((s) => s.id);
    const db = createClient();
    const results = await Promise.all([
      show.length ? db.from("services").update({ on_home: true }).in("id", show) : null,
      hide.length ? db.from("services").update({ on_home: false }).in("id", hide) : null,
    ]);
    setBusy(false);
    const failed = results.find((r) => r?.error);
    if (failed?.error) return setError(/fetch/i.test(failed.error.message) ? "Not saved: check the internet and try again." : failed.error.message);
    onDone(Object.fromEntries(changed.map((s) => [s.id, draft[s.id]])));
  };

  const tile = (s: ServiceOption, isOn: boolean) => (
    <button
      key={s.id}
      type="button"
      aria-pressed={isOn}
      aria-label={`${s.name}: ${isOn ? "on home screen, tap to hide" : "hidden, tap to show"}`}
      onClick={() => setMany([s], !isOn)}
      className={cx(
        "relative flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 py-2.5 text-center transition",
        isOn ? "border-rule hover:border-out" : "border-dashed border-rule-strong opacity-55 hover:border-accent hover:opacity-100",
      )}
    >
      <span
        className={cx(
          "absolute top-1.5 right-1.5 inline-flex size-6 items-center justify-center rounded-full",
          isOn ? "bg-danger-soft text-out" : "bg-accent-soft text-accent",
        )}
        aria-hidden
      >
        {isOn ? <Minus size={14} /> : <Plus size={14} />}
      </span>
      <ServiceGlyph name={s.name} flow={s.flow} size="lg" />
      <span className="line-clamp-2 text-[13px] leading-tight font-medium">{s.name}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-accent p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">Edit home tiles</p>
          <p className="text-sm text-ink-soft">Tap tiles to hide or add back, then Save. Hidden ones still come up in search.</p>
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-rule-strong bg-raised px-3 focus-within:border-accent">
        <Search size={16} className="shrink-0 text-ink-soft" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a tile…"
          aria-label="Find a tile"
          className="min-h-10 w-full bg-transparent text-ink placeholder:text-ink-soft/70 focus:outline-none"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <Eye size={16} aria-hidden /> On home screen <span className="text-ink-soft">{on.length}</span>
        </h3>
        {on.length ? (
          <button type="button" onClick={() => setMany(on, false)} className="text-sm font-medium text-out hover:underline">
            Hide all
          </button>
        ) : null}
      </div>
      {on.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{on.map((s) => tile(s, true))}</div>
      ) : (
        <p className="text-center text-sm text-ink-soft">No tiles on the home screen.</p>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-rule pt-3">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          <EyeOff size={16} aria-hidden /> Hidden · tap to add <span className="text-ink-soft">{off.length}</span>
        </h3>
        {off.length ? (
          <button type="button" onClick={() => setMany(off, true)} className="text-sm font-medium text-accent hover:underline">
            Add all
          </button>
        ) : null}
      </div>
      {off.length ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{off.map((s) => tile(s, false))}</div>
      ) : (
        <p className="text-center text-sm text-ink-soft">Nothing hidden.</p>
      )}

      {error ? <Banner>{error}</Banner> : null}
      <div className="sticky bottom-2 flex gap-2 rounded-xl bg-raised pt-1">
        <Button type="button" variant="ghost" disabled={busy} className="min-h-12 flex-1" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="button" disabled={busy} className="min-h-12 flex-[2]" onClick={() => void save()}>
          {busy ? "Saving…" : changed.length ? `Save ${changed.length} ${changed.length === 1 ? "change" : "changes"}` : "Done"}
        </Button>
      </div>
    </div>
  );
}
