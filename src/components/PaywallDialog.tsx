"use client";

import { Crown } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PricingPlans } from "@/components/PricingPlans";

type PaywallDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: string;
};

export function PaywallDialog({ open, onOpenChange, reason }: PaywallDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto border-border/70 bg-card/95 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
        <DialogHeader className="text-left mb-4">
          <div className="mb-2 flex items-center gap-2 text-primary">
            <Crown className="h-5 w-5" aria-hidden />
            <span className="text-sm font-medium">Plans</span>
          </div>
          <DialogTitle className="text-2xl sm:text-3xl">{reason ?? "Make more with MockupVid."}</DialogTitle>
          <DialogDescription>Pay securely by card or M-PESA through Paystack.</DialogDescription>
        </DialogHeader>
        <PricingPlans compact />
      </DialogContent>
    </Dialog>
  );
}

export default PaywallDialog;
