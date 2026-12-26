"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

/** The customer's logo for their videos (Premium). */
export function LogoUploader({ initialUrl }: { initialUrl: string | null }) {
  const { toast } = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const send = async (init: RequestInit) => {
    setBusy(true);
    try {
      const res = await fetch("/api/account/logo", init);
      const data = (await res.json().catch(() => ({}))) as { logoUrl?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Please try again.");
      setUrl(data.logoUrl ?? null);
    } catch (err) {
      toast({ title: "Logo not changed", description: err instanceof Error ? err.message : "Please try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      {url && <img src={url} alt="Your logo" className="h-16 max-w-40 rounded-lg bg-white object-contain p-2" />}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Logo file"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void send({ method: "POST", body: file });
        }}
      />
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Upload className="mr-2 h-4 w-4" aria-hidden />}
          {url ? "Change logo" : "Add your logo"}
        </Button>
        {url && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void send({ method: "DELETE" })}>
            Remove
          </Button>
        )}
      </div>
    </div>
  );
}
