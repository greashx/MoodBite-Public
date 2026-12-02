import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { ChefHat, Loader2 } from "lucide-react";
import type { PlannedNight } from "@/lib/moodbite/fridgePlanTypes";
import { useTranslation } from "@/lib/i18n";

interface NightPreparationModalProps {
  night: PlannedNight | null;
}

export function NightPreparationModal({ night }: NightPreparationModalProps) {
  const { t } = useTranslation();

  // Lock background scrolling and touch interactions while recipe preparation is in progress
  useEffect(() => {
    if (!night || typeof document === "undefined") {
      return undefined;
    }
    const originalOverflow = document.body.style.overflow;
    const originalTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.touchAction = originalTouchAction;
    };
  }, [night]);

  if (!night || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[9999] w-screen h-screen min-h-[100dvh] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-in fade-in duration-200 touch-none select-none overscroll-none"
    >
      <div className="w-full max-w-xs rounded-3xl border border-primary/30 bg-card p-5 shadow-2xl text-center relative overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Subtle background glow */}
        <div className="absolute -top-12 -left-12 w-28 h-28 bg-primary/15 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-12 -right-12 w-28 h-28 bg-emerald-500/15 rounded-full blur-2xl pointer-events-none" />

        {/* Animated Chef Hat Icon */}
        <div className="mx-auto mb-3 relative inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10 text-primary border border-primary/25 shadow-inner">
          <ChefHat size={28} className="animate-bounce" />
          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-primary text-[8px] font-bold text-primary-foreground items-center justify-center">
              ✦
            </span>
          </span>
        </div>

        <h3 className="font-display text-base font-bold text-foreground mb-1">
          {t.wizard.nightPreparationTitle.replace("{night}", String(night.nightNumber))}
        </h3>
        <p className="text-xs font-semibold text-primary truncate px-2 mb-3">
          {night.dish?.title ||
            t.wizard.planNightFraction.replace("{night}", String(night.nightNumber))}
        </p>

        {/* Looping / Pulsing Progress Bar */}
        <div className="w-full bg-muted rounded-full h-1.5 mb-3 overflow-hidden">
          <div className="bg-primary h-full rounded-full w-3/4 animate-pulse" />
        </div>

        <p className="text-[11px] text-muted-foreground flex items-center justify-center gap-1.5">
          <Loader2 className="w-3 h-3 animate-spin text-primary" />
          <span>{t.wizard.nightPreparationSubtitle}</span>
        </p>
      </div>
    </div>,
    document.body,
  );
}
