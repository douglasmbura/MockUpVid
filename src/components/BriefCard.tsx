"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Brief } from "@/lib/plan";

const FIELDS = [
  { key: "name", label: "Business name", rows: 1 },
  { key: "offer", label: "What you do", rows: 3 },
  { key: "audience", label: "Who it's for", rows: 1 },
  { key: "problem", label: "The problem you solve", rows: 2 },
  { key: "benefits", label: "Main benefits, one per line", rows: 5 },
  { key: "proof", label: "Proof, one per line (customer numbers, ratings, guarantees)", rows: 3 },
  { key: "cta", label: "What viewers should do next", rows: 1 },
] as const;

const toText = (v: string | string[]) => (Array.isArray(v) ? v.join("\n") : v);
const box =
  "w-full rounded-lg border border-input bg-background/60 px-3 py-2 text-base md:text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What we understood about the business, for the user to check and correct. */
export function BriefCard({ brief, pagesRead, onChange }: { brief: Brief; pagesRead: number; onChange: (b: Brief) => void }) {
  const [draft, setDraft] = useState<Record<string, string> | null>(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
    onChange({
      ...brief,
      name: draft.name.trim() || brief.name,
      offer: draft.offer.trim(),
      audience: draft.audience.trim(),
      problem: draft.problem.trim(),
      benefits: lines(draft.benefits),
      proof: lines(draft.proof),
      cta: draft.cta.trim(),
    });
    setDraft(null);
  };

  if (draft) {
    return (
      <form onSubmit={save} className="glass rounded-2xl p-5 sm:p-6 max-w-4xl mx-auto mb-6">
        <h2 className="text-xl font-semibold mb-4">Edit the summary</h2>
        <div className="space-y-4">
          {FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="block text-sm font-medium mb-1.5">{f.label}</span>
              {f.rows === 1 ? (
                <input value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} className={box} />
              ) : (
                <textarea value={draft[f.key]} rows={f.rows} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} className={`${box} resize-y`} />
              )}
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          <Button type="submit">Save summary</Button>
        </div>
      </form>
    );
  }

  return (
    <section className="glass rounded-2xl p-5 sm:p-6 max-w-4xl mx-auto mb-6" aria-labelledby="brief">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground mb-1">What we learned from {pagesRead === 1 ? "your home page" : `${pagesRead} pages of your website`}</p>
          <h2 id="brief" className="text-2xl font-semibold">{brief.name}</h2>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setDraft(Object.fromEntries(FIELDS.map((f) => [f.key, toText(brief[f.key])])))}
        >
          <Pencil className="w-3.5 h-3.5 mr-2" aria-hidden /> Edit
        </Button>
      </div>
      <p className="mt-3 leading-relaxed max-w-3xl">{brief.offer}</p>
      <div className="grid sm:grid-cols-2 gap-x-8 gap-y-4 mt-5 text-sm">
        {brief.benefits.length > 0 && (
          <div>
            <h3 className="font-medium mb-1.5">Main benefits</h3>
            <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
              {brief.benefits.map((b) => <li key={b}>{b}</li>)}
            </ul>
          </div>
        )}
        <div className="space-y-4">
          {brief.audience && (
            <div>
              <h3 className="font-medium mb-1">Who it&apos;s for</h3>
              <p className="text-muted-foreground">{brief.audience}</p>
            </div>
          )}
          {brief.proof.length > 0 && (
            <div>
              <h3 className="font-medium mb-1">Proof</h3>
              <p className="text-muted-foreground">{brief.proof.join(" ")}</p>
            </div>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground mt-5">Your video script is written from this, so fix anything that isn&apos;t right.</p>
    </section>
  );
}
