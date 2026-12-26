"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountSummary, Currency } from "@/lib/plans";

type AccountData = {
  user: { id: string; email?: string } | null;
  account?: AccountSummary | null;
  /** Currency for card payments. */
  cardCurrency?: Currency;
};
export type AccountState = {
  loading: boolean;
  user: AccountData["user"];
  account: AccountSummary | null;
  cardCurrency: Currency;
};

const CHANGED = "mockupvid:account-changed";
/** Call after something used up a video or screenshot, so every counter on the page updates. */
export const accountChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Signed-in user, plan and monthly usage for client components. */
export function useAccount(): AccountState {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AccountData | null>(null);

  const load = useCallback(async (isStale: () => boolean) => {
    const next = await fetch("/api/account", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AccountData>) : null))
      .catch(() => null);
    if (isStale()) return;
    setData((old) => next ?? old);
    setLoading(false);
  }, []);

  useEffect(() => {
    let gone = false;
    const refresh = () => void load(() => gone);
    refresh();
    window.addEventListener(CHANGED, refresh);
    return () => {
      gone = true;
      window.removeEventListener(CHANGED, refresh);
    };
  }, [load]);

  return { loading, user: data?.user ?? null, account: data?.account ?? null, cardCurrency: data?.cardCurrency ?? "USD" };
}
