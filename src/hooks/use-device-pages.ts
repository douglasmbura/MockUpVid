"use client";

import { useCallback, useRef, useState } from "react";

type Page = { url: string; screenshot: string; title?: string };
type Device = "mobile" | "tablet";
type Entry = { source: Page[]; status: "loading" | "ready" | "failed"; pages: Page[]; error?: string };

const pathOf = (url: string) => {
  try {
    const u = new URL(url.includes("://") ? url : `https://${url}`);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`;
  } catch {
    return url;
  }
};

/**
 * Phone and tablet versions of the walkthrough pages. They cost extra captures, so they are only loaded
 * when `load` is called. The home page reuses the capture we already have.
 */
export function useDevicePages(siteUrl: string | undefined, pages: Page[], home: Partial<Record<Device, string>>) {
  const [entries, setEntries] = useState<Partial<Record<Device, Entry>>>({});
  const started = useRef<Partial<Record<Device, Page[]>>>({});

  const load = useCallback(
    async (device: Device, retry = false) => {
      if (!siteUrl || !pages.length || (!retry && started.current[device] === pages)) return;
      started.current[device] = pages;
      const save = (entry: Omit<Entry, "source">) => {
        // Ignore answers for a website the user has already moved on from.
        if (started.current[device] === pages) setEntries((prev) => ({ ...prev, [device]: { source: pages, ...entry } }));
      };
      save({ status: "loading", pages: [] });

      const shots = new Map<string, string>();
      const homeShot = home[device];
      if (homeShot) shots.set(pathOf(siteUrl), homeShot);
      const missing = pages.filter((p) => !shots.has(pathOf(p.url)));
      let error: string | undefined;
      if (missing.length) {
        try {
          const res = await fetch("/api/navigate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: siteUrl, device, pages: missing.map((p) => p.url) }),
          });
          const data = (await res.json()) as { error?: string; pages?: Array<{ url: string; screenshot: string | null }> };
          if (!res.ok) error = data.error;
          for (const p of data.pages ?? []) if (p.screenshot) shots.set(pathOf(p.url), p.screenshot);
        } catch {
          error = "Please try again.";
        }
      }
      const found = pages.flatMap((p) => {
        const screenshot = shots.get(pathOf(p.url));
        return screenshot ? [{ ...p, screenshot }] : [];
      });
      save({ status: found.length ? "ready" : "failed", pages: found, error });
    },
    [siteUrl, pages, home],
  );

  const get = (device: Device): Entry | undefined => (entries[device]?.source === pages ? entries[device] : undefined);
  return { get, load };
}
