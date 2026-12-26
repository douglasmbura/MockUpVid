"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Globe, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AUTH_ENABLED } from "@/lib/features";
import { PLANS } from "@/lib/plans";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface UrlInputProps {
  onSubmit: (url: string) => void;
  isLoading?: boolean;
  initialUrl?: string;
}

export const UrlInput = ({ onSubmit, isLoading, initialUrl = "" }: UrlInputProps) => {
  const [protocol, setProtocol] = useState(initialUrl.startsWith("http://") ? "http://" : "https://");
  const [url, setUrl] = useState(initialUrl.replace(/^https?:\/\//i, ""));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim()) {
      onSubmit(`${protocol}${url.trim()}`);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="w-full max-w-2xl mx-auto"
    >
      <form onSubmit={handleSubmit} className="relative">
        <div className="glass rounded-2xl p-2 glow">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="flex items-center gap-2 pl-4">
              <Globe className="w-5 h-5 text-primary" />
            </div>
            
            <Select value={protocol} onValueChange={setProtocol}>
              <SelectTrigger aria-label="http or https" className="hidden sm:flex w-[110px] border-0 bg-transparent focus:ring-0 text-muted-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="https://">https://</SelectItem>
                <SelectItem value="http://">http://</SelectItem>
              </SelectContent>
            </Select>
            
            <Input
              type="text"
              placeholder="www.example.com"
              value={url}
              onChange={(e) => {
                const pasted = e.target.value.match(/^https?:\/\//i)?.[0].toLowerCase();
                if (pasted) setProtocol(pasted);
                setUrl(e.target.value.replace(/^https?:\/\//i, ""));
              }}
              aria-label="Website URL"
              inputMode="url"
              className="flex-1 min-w-0 border-0 bg-transparent text-foreground placeholder:text-muted-foreground focus-visible:ring-0 text-lg"
            />
            
            <Button
              type="submit"
              disabled={!url.trim() || isLoading}
              size="lg"
              className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-6 rounded-xl transition-all duration-300 hover:scale-105 hover:shadow-lg hover:shadow-primary/25"
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-label="Analyzing" />
              ) : (
                <>
                  Analyze my website
                  <ArrowRight className="w-4 h-4 ml-2" />
                </>
              )}
            </Button>
          </div>
        </div>
      </form>
      
      <p className="text-center text-sm text-muted-foreground mt-4">
        {AUTH_ENABLED ? `Free plan: ${PLANS.free.screenshots} website screenshots and ${PLANS.free.videos} video a month. No card needed.` : "We'll read your site first. Then you choose screenshots or a video. Free, no sign-up."}
      </p>
    </motion.div>
  );
};
