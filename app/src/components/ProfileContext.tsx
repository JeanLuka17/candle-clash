import { createContext, useContext, useMemo, useSyncExternalStore, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { ASSETS } from "../lib/config";
import { fresh, type Mode, type Profile } from "../lib/progress";
import { local as l } from "./CardView";
import { dimension } from "./Graphics";

type Value = { profile: Profile; update: Dispatch<SetStateAction<Profile>> };
// Keep the provider and lazy Arcade consumers on the same context across Vite refreshes.
const Context: React.Context<Value | null> = import.meta.hot?.data.profileContext ?? createContext<Value | null>(null);
if (import.meta.hot) import.meta.hot.data.profileContext = Context;
export const useProfile = () => useContext(Context)!;

function decode(raw: string | null | undefined): Profile {
  try {
    const data = JSON.parse(raw ?? "null");
    if (data?.stats?.length === 5 && data.badges?.length === 6 && Array.isArray(data.history))
      return {...fresh(), ...data};
  } catch { /* invalid save */ }
  return fresh();
}

const apply = (p: Profile, action: SetStateAction<Profile>) => typeof action === "function" ? action(p) : action;

function profileStore(key: string) {
  function read() {
    try { return localStorage.getItem(key); } catch { return undefined; }
  }
  let saved = read(); // undefined means memory only; null means no save yet.
  let profile = decode(saved);
  const pending: SetStateAction<Profile>[] = [];
  let notify: (() => void) | undefined;

  function refresh() {
    if (saved === undefined) return;
    const raw = read();
    if (raw === saved) return;
    saved = raw;
    if (raw === undefined) return;
    // Only replay optimistic edits when another tab changed their base.
    const latest = decode(raw);
    profile = pending.reduce<Profile>(apply, latest);
    if (profile === latest) pending.length = 0;
    notify?.();
  }

  function flush() {
    refresh();
    if (!pending.length) return;
    pending.length = 0;
    if (saved === undefined) return;
    try {
      saved = JSON.stringify(profile);
      localStorage.setItem(key, saved);
    } catch { saved = undefined; }
  }

  function update(action: SetStateAction<Profile>) {
    const next = apply(profile, action);
    if (next === profile) return;
    profile = next;
    notify?.();
    if (saved === undefined || pending.push(action) > 1) return;
    if (navigator.locks) void navigator.locks.request(key, flush).catch(flush);
    else flush();
  }

  function subscribe(onChange: () => void) {
    notify = onChange;
    const sync = (event?: StorageEvent) => {
      if (!pending.length && (event?.key == null || event.key === key)) refresh();
    };
    window.addEventListener("storage", sync);
    sync();
    return () => {
      notify = undefined;
      window.removeEventListener("storage", sync);
    };
  }
  return { subscribe, getSnapshot: () => profile, update };
}

export function ProfileProvider({ owner, children }: { owner: string; children: ReactNode }) {
  const store = useMemo(() => profileStore(`candle-clash:profile:v1:${owner}`), [owner]);
  const profile = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return <Context.Provider value={{profile, update: store.update}}>{children}</Context.Provider>;
}

export const modeName = (mode: Mode) => ({
  lesson: l("Learn by playing", "Aprender jugando"), training: l(`${dimension()} Duel`, `Duelo ${dimension()}`),
  pulse: l("Live practice","Práctica en vivo"),
  daily: l("Daily challenge", "Desafío diario"), survival: l("Survival", "Supervivencia"),
  draft: "Draft", boss: l("Bosses","Jefes"), pvp: "PvP", live: l("Live", "En vivo"),
})[mode];

export const badges = ["First Blood", "Diamond Hands", "Market Prophet", "Comeback King", "Bear Hunter", "Collector"];
export const avatarUrl = (id: number) => id>=6 && id<=11 ? `/fighters/${id}.svg` : `/art/${ASSETS[id]?.toLowerCase() ?? "nexus"}.webp`;
