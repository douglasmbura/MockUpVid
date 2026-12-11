import { describe, expect, it } from "vitest";
import { describeError, normalizeSupabaseUrl } from "./config";

const ref = "pptrolqotieblwthhcja";

describe("normalizeSupabaseUrl", () => {
  it("keeps a proper API URL", () => {
    expect(normalizeSupabaseUrl(`https://${ref}.supabase.co/`)).toEqual({ url: `https://${ref}.supabase.co` });
  });
  it("fixes a dashboard link", () => {
    const r = normalizeSupabaseUrl(`https://supabase.com/dashboard/project/${ref}/settings/api`);
    expect(r).toMatchObject({ url: `https://${ref}.supabase.co` });
  });
  it("accepts a bare ref", () => {
    expect(normalizeSupabaseUrl(ref)).toMatchObject({ url: `https://${ref}.supabase.co` });
  });
  it("rejects the Supabase website and empty values", () => {
    expect(normalizeSupabaseUrl("https://supabase.com/docs")).toHaveProperty("error");
    expect(normalizeSupabaseUrl("")).toHaveProperty("error");
  });
});

describe("describeError", () => {
  it("falls back to the whole error when the message is empty", () => {
    expect(describeError({ message: "", code: "" } as never)).toContain("{");
    expect(describeError({ message: "boom", code: "42501" })).toBe("boom | code 42501");
  });
});
