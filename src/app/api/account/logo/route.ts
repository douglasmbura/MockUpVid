import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getAccountSummary } from "@/lib/account";
import { jsonError } from "@/lib/api-errors";
import { imageType } from "@/lib/image-type";
import { hasPremiumExtras } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const MAX_BYTES = 2 * 1024 * 1024;

async function signedInUser() {
  const supabase = await createClient();
  return (await supabase.auth.getUser()).data.user;
}

/** Saves the logo shown on the user's videos. The body is the image file itself. */
export async function POST(request: Request) {
  const user = await signedInUser();
  if (!user) return jsonError(401, "Sign in to add a logo.", { code: "auth_required" });
  const admin = createAdminClient();
  const account = await getAccountSummary(admin, user.id);
  if (!hasPremiumExtras(account.plan)) return jsonError(402, "Your own logo on videos is part of Premium.", { code: "upgrade_required" });

  if (Number(request.headers.get("content-length")) > MAX_BYTES) return jsonError(413, "That file is over 2 MB. Pick a smaller one.");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_BYTES) return jsonError(413, "That file is over 2 MB. Pick a smaller one.");
  const type = imageType(bytes);
  if (!type) return jsonError(400, "Use a PNG, JPG or WebP image.");

  // A new name each time: videos already waiting keep the logo they were ordered with.
  const path = `${user.id}/${randomUUID()}.${type.ext}`;
  const upload = await admin.storage.from("logos").upload(path, bytes, { contentType: type.mime, cacheControl: "31536000" });
  if (upload.error) {
    console.error("logo upload failed", upload.error);
    return jsonError(500, "We couldn't save your logo. Please try again.");
  }
  const logoUrl = admin.storage.from("logos").getPublicUrl(path).data.publicUrl;
  const { error } = await admin.from("profiles").update({ logo_url: logoUrl }).eq("id", user.id);
  if (error) return jsonError(500, "We couldn't save your logo. Please try again.");
  return NextResponse.json({ success: true, logoUrl });
}

export async function DELETE() {
  const user = await signedInUser();
  if (!user) return jsonError(401, "Sign in to change your logo.", { code: "auth_required" });
  const { error } = await createAdminClient().from("profiles").update({ logo_url: null }).eq("id", user.id);
  if (error) return jsonError(500, "We couldn't remove your logo. Please try again.");
  return NextResponse.json({ success: true });
}
