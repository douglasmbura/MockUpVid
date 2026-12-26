import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { AUTH_ENABLED } from "@/lib/features";
import { PLANS } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: true },
  alternates: { canonical: "/login" },
};

export default function LoginPage() {
  if (!AUTH_ENABLED) redirect("/");
  return (
    <div className="max-w-md mx-auto py-12">
      <h1 className="text-3xl font-bold tracking-tight mb-2 text-center">Sign in to MockupVid</h1>
      <p className="text-muted-foreground text-center mb-8">The Free plan includes {PLANS.free.screenshots} website screenshots and {PLANS.free.videos} video a month. No card needed.</p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
