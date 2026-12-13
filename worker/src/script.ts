import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { PageContent } from "./capture.js";

/**
 * A voice-over script. The hook plays over the title card, each entry of `pages` while that
 * page is on screen (one sentence per string, so captions and timing line up), and the CTA
 * over the closing card.
 */
export type Script = { hook: string; pages: string[][]; cta: string };

export type ScriptPage = { url: string; title: string; content?: PageContent };

const ScriptSchema = z.object({
  hook: z.string(),
  pages: z.array(z.object({ sentences: z.array(z.string()) })),
  cta: z.string(),
});

// About 2.6 spoken words per second at a natural pace.
const WORDS = { hook: 14, perPage: 30, singlePage: 70, cta: 14 };

const SYSTEM = `You write voice-over scripts for short promotional videos of websites.
The video shows the real website on a device: it opens on a title card, scrolls through each page in turn, then ends on a closing card.
Write like a confident, warm product marketer speaking out loud: plain spoken English, short sentences, concrete benefits taken from the site's own content, no hype words like "revolutionary" or "game-changing", no emojis, no markdown, no stage directions.
Never invent facts, prices, numbers, customers or features the site content does not state. Say the product's name the way the site writes it.
The text is also shown as captions, so write it the way it should read on screen; avoid symbols that read badly aloud (write "24/7" as "around the clock", "&" as "and"). Write web addresses normally, like example.com.`;

function describePages(pages: ScriptPage[]): string {
  return pages
    .map((p, i) => {
      const c = p.content;
      const parts = [`## Page ${i + 1}: ${p.title || p.url}`, `URL: ${p.url}`];
      if (c?.description) parts.push(`Meta description: ${c.description}`);
      if (c?.headings.length) parts.push(`Headings: ${c.headings.join(" | ")}`);
      if (c?.actions.length) parts.push(`Buttons: ${c.actions.join(" | ")}`);
      if (c?.text) parts.push(`Visible text:\n${c.text}`);
      return parts.join("\n");
    })
    .join("\n\n");
}

function wordCount(s: string) {
  return s.split(/\s+/).filter(Boolean).length;
}

/** Keeps the script inside the time budget even if the model ran long. */
function fit(script: Script, pageCount: number): Script {
  const perPage = pageCount === 1 ? WORDS.singlePage : WORDS.perPage;
  const pages = Array.from({ length: pageCount }, (_, i) => {
    const out: string[] = [];
    let words = 0;
    for (const s of script.pages[i] ?? []) {
      const n = wordCount(s);
      if (out.length && words + n > perPage * 1.25) break;
      out.push(s.trim());
      words += n;
    }
    return out.filter(Boolean);
  });
  return { hook: script.hook.trim(), pages, cta: script.cta.trim() };
}

const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

const asSentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** A plain script from the page's own words, used when no Anthropic API key is set or the call fails. */
export function fallbackScript(siteTitle: string, siteUrl: string, pages: ScriptPage[]): Script {
  const host = new URL(siteUrl).hostname.replace(/^www\./, "");
  const first = pages[0]?.content;
  const short = (s?: string) => (s && wordCount(s) <= 16 ? s : undefined);
  const tagline = short(first?.description ? sentences(first.description)[0] : undefined) ?? short(first?.headings[0]);
  const hook = tagline ? `Meet ${siteTitle}. ${asSentence(tagline)}` : `Meet ${siteTitle}.`;
  const body = pages.map((p, i) => {
    const c = p.content;
    const heads = (c?.headings ?? []).filter((h) => wordCount(h) >= 3 && wordCount(h) <= 16 && h !== tagline);
    const picked = (pages.length === 1 ? heads.slice(1, 4) : heads.slice(i === 0 ? 1 : 0, (i === 0 ? 1 : 0) + 2)).map(asSentence);
    if (picked.length) return picked;
    const about = short(c?.description ? sentences(c.description)[0] : undefined);
    if (about && about !== tagline) return [asSentence(about)];
    const name = (p.title || "").split(/\s[|–—-]\s/)[0].trim();
    if (i === 0) return [`Take a look at what ${siteTitle} can do for you.`];
    return name && name !== siteTitle && wordCount(name) <= 6 ? [`Here's the ${name} page.`] : [];
  });
  return fit({ hook, pages: body, cta: `Visit ${host} to get started today.` }, pages.length);
}

/**
 * Writes the voice-over with Claude from what the capture read on each page.
 * Needs ANTHROPIC_API_KEY; without it (or on any error) the page's own headings are used.
 */
export async function writeScript(siteTitle: string, siteUrl: string, pages: ScriptPage[]): Promise<{ script: Script; source: "claude" | "fallback" }> {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return { script: fallbackScript(siteTitle, siteUrl, pages), source: "fallback" };

  const single = pages.length === 1;
  const prompt = `Write the voice-over for a promotional video of ${siteUrl} (product name: "${siteTitle}").

${describePages(pages)}

Rules for this video:
- "hook": one or two sentences, at most ${WORDS.hook} words, played over the opening title card. Name the product and its core promise.
- "pages": exactly ${pages.length} ${single ? "entry" : "entries"}, in order, one per page above. Each is spoken while that page is on screen, so talk about what that page shows. ${
    single
      ? `As the page scrolls from top to bottom, cover its main sections in order in 3 to 5 sentences, at most ${WORDS.singlePage} words in total.`
      : `Each entry is 1 to 3 sentences, at most ${WORDS.perPage} words.`
  } Put each sentence in its own string.
- "cta": one sentence, at most ${WORDS.cta} words, played over the closing card. Invite the viewer to act, using the site's main call to action if it has one, and mention the web address.
The whole script should flow as one spoken piece.`;

  try {
    const client = new Anthropic({ maxRetries: 2, timeout: 60_000 });
    const res = await client.beta.messages.parse({
      model: process.env.SCRIPT_MODEL || "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(ScriptSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    const out = res.parsed_output;
    if (res.stop_reason === "refusal" || !out) throw new Error(`no script (stop_reason ${res.stop_reason})`);
    const script = fit({ hook: out.hook, pages: out.pages.map((p) => p.sentences), cta: out.cta }, pages.length);
    if (!script.hook || !script.cta) throw new Error("script was empty");
    return { script, source: "claude" };
  } catch (err) {
    console.warn("Script writing with Claude failed, using the page's own headings:", err instanceof Error ? err.message : err);
    return { script: fallbackScript(siteTitle, siteUrl, pages), source: "fallback" };
  }
}
