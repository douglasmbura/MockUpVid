"use client";

import { useCallback, useEffect, useState } from "react";
import type { PlanId } from "@/lib/plans";

export type AccountState = {
  loading: boolean;
  user: { id: string; email?: string } | null;
  account: { plan: PlanId; used: number; limit: number } | null;
  refresh: () => Promise<void>;
};

async function fetchAccount() {
  try {
    const res = await fetch("/api/account", { cache: "no-store" });
    return await res.json();
  } catch {
    return null;
  }
}

/** Signed-in user, plan and monthly usage for client components. */
export function useAccount(): AccountState {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AccountState["user"]>(null);
  const [account, setAccount] = useState<AccountState["account"]>(null);

  const apply = useCallback((data: { user?: AccountState["user"]; account?: AccountState["account"] } | null) => {
    setUser(data?.user ?? null);
    setAccount(data?.account ?? null);
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    apply(await fetchAccount());
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    fetchAccount().then((data) => {
      if (!cancelled) apply(data);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  return { loading, user, account, refresh };
}
