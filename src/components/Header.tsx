"use client";

import Link from "next/link";
import { Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/hooks/use-account";
import { PLANS } from "@/lib/plans";
import { AUTH_ENABLED } from "@/lib/features";

export const Header = () => {
  const { user, account, loading } = useAccount();
  const videosLeft = account ? Math.max(0, account.videos.limit - account.videos.used) + account.pack.videos : 0;

  return (
    <header className="relative z-10">
      <div className="container mx-auto px-4 py-6">
        <nav className="flex items-center justify-between gap-4" aria-label="Main">
          <Link href="/" className="flex items-center gap-3" aria-label="MockupVid home">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-primary to-primary/50 flex items-center justify-center glow">
              <div className="flex items-center gap-0.5">
                <Smartphone className="w-3 h-3 text-primary-foreground" aria-hidden />
                <Monitor className="w-4 h-4 text-primary-foreground" aria-hidden />
              </div>
            </div>
            <div className="hidden sm:block">
              <div className="text-xl font-bold tracking-tight">
                <span className="gradient-text">MockupVid</span>
              </div>
              <p className="text-xs text-muted-foreground">Website mockup generator</p>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-4 text-sm">
            <Link href="/pricing" className="text-muted-foreground hover:text-foreground transition-colors">
              Pricing
            </Link>
            {!AUTH_ENABLED ? null : loading ? (
              <div className="h-9 w-24" />
            ) : user ? (
              <>
                {account && (
                  <span className="hidden md:inline text-xs text-muted-foreground">
                    {PLANS[account.plan].name}, {videosLeft} {videosLeft === 1 ? "video" : "videos"} left
                  </span>
                )}
                <Button asChild variant="outline" size="sm" className="border-primary/40 hover:bg-primary/10">
                  <Link href="/account">Account</Link>
                </Button>
              </>
            ) : (
              <>
                <Link href="/login" className="text-muted-foreground hover:text-foreground transition-colors">
                  Sign in
                </Link>
                <Button asChild size="sm">
                  <Link href="/login">Start free</Link>
                </Button>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
};
