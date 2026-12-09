"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/";
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">(searchParams.get("error") ? "error" : "idle");
  const [message, setMessage] = useState(searchParams.get("error") ? "That sign-in link didn't work. Please request a new one." : "");

  // Only offer Google when it's switched on in Supabase; otherwise clicking it shows a raw
  // "provider is not enabled" error page.
  const [googleEnabled, setGoogleEnabled] = useState(false);
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((res) => (res.ok ? res.json() : null))
      .then((settings) => setGoogleEnabled(!!settings?.external?.google))
      .catch(() => setGoogleEnabled(false));
  }, []);

  const friendly = (msg: string) => {
    if (/provider is not enabled|unsupported provider/i.test(msg)) {
      return "Email sign-in isn't switched on yet. Enable the Email provider in Supabase → Authentication → Sign In / Providers.";
    }
    if (/rate limit/i.test(msg)) return "Too many sign-in emails were sent. Please wait a minute and try again.";
    return msg;
  };

  const redirectTo = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  const sendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    const { error } = await createClient().auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } });
    if (error) {
      setState("error");
      setMessage(friendly(error.message));
    } else {
      setState("sent");
      setMessage(`Check ${email} for a sign-in link.`);
    }
  };

  const google = async () => {
    const { error } = await createClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirectTo() } });
    if (error) {
      setState("error");
      setMessage(friendly(error.message));
    }
  };

  return (
    <div className="glass rounded-2xl p-6 space-y-6">
      {googleEnabled && (
        <>
          <Button type="button" variant="outline" className="w-full" onClick={google}>
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or
            <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <form onSubmit={sendLink} className="space-y-3">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        <Button type="submit" className="w-full" disabled={state === "sending" || !email}>
          {state === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Mail className="h-4 w-4 mr-2" aria-hidden />Email me a sign-in link</>}
        </Button>
      </form>
      {message && (
        <p role="status" className={state === "error" ? "text-sm text-destructive" : "text-sm text-primary"}>
          {message}
        </p>
      )}
    </div>
  );
}
