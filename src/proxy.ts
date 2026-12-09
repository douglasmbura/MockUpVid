import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static assets, images and the Paddle webhook (which must read the raw body untouched).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/paddle/webhook|.*\\.(?:png|jpg|jpeg|svg|webp|ico|xml|txt)$).*)"],
};
