import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const claudeEnabled = () => !!process.env.ANTHROPIC_API_KEY?.trim();

/** One structured answer from Claude. Throws when there isn't a usable one. */
export async function askClaude<T extends z.ZodType>(schema: T, system: string, prompt: string): Promise<z.infer<T>> {
  const client = new Anthropic({ maxRetries: 1, timeout: 45_000 });
  const res = await client.beta.messages.parse({
    model: process.env.SCRIPT_MODEL || "claude-opus-5-6",
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: prompt }],
  });
  if (res.stop_reason !== "end_turn" || !res.parsed_output) throw new Error(`no usable answer (${res.stop_reason})`);
  return res.parsed_output;
}
