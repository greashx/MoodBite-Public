import React, { useState } from "react";
import { Flame, Shield, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { RescueStreakState } from "@/lib/moodbite/retentionEngine";
import { useTranslation } from "@/lib/i18n";

interface StreakBadgeProps {
  streak: RescueStreakState;
}

export function StreakBadge({ streak }: StreakBadgeProps) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();

  const current = streak?.currentStreak ?? 0;
  const shields = streak?.shieldsAvailable ?? 0;
  const best = streak?.bestStreak ?? 0;
  const nextShieldProgress = current % 3; // 0, 1, or 2 out of 3

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t.streak.viewStreakAria}
          className="group flex items-center gap-1 sm:gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 sm:px-2.5 py-0.5 sm:py-1 text-[11px] sm:text-xs font-semibold text-amber-700 dark:text-amber-300 transition-all hover:bg-amber-500/20 active:scale-95 shadow-xs shrink-0 cursor-pointer"
        >
          <span className="flex items-center gap-0.5">
            <Flame className="h-3.5 w-3.5 fill-amber-500 text-amber-500 animate-pulse shrink-0" />
            <span className="tabular-nums font-bold">{current}</span>
          </span>
          <span
            className={`h-3 w-[1px] bg-amber-500/30 ${shields > 0 ? "inline-block" : "hidden sm:inline-block"}`}
          />
          <span
            className={`items-center gap-0.5 text-muted-foreground group-hover:text-foreground ${shields > 0 ? "flex" : "hidden sm:flex"}`}
          >
            <Shield
              className={`h-3 w-3 shrink-0 ${shields > 0 ? "fill-blue-500/40 text-blue-500" : "text-muted-foreground"}`}
            />
            <span className="tabular-nums font-medium text-[11px]">{shields}</span>
          </span>
        </button>
      </DialogTrigger>

      <DialogContent className="w-[92vw] max-w-sm p-5 rounded-3xl border-border bg-card shadow-2xl text-card-foreground">
        <DialogHeader className="flex flex-row items-start justify-between pb-3 border-b border-border/80 pr-6">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-500 shrink-0">
              <Flame className="h-5 w-5 fill-amber-500 text-amber-500" />
            </div>
            <div>
              <DialogTitle className="text-sm sm:text-base font-bold text-foreground">
                {t.streak.cleanCookHabit}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">{t.streak.keepMomentum}</p>
            </div>
          </div>
          <span className="rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-[11px] font-bold text-primary shrink-0 self-center">
            {t.streak.best}: {best}
          </span>
        </DialogHeader>

        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between rounded-2xl bg-muted/60 p-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
              <span className="font-semibold text-foreground">{t.streak.currentStreak}</span>
            </div>
            <span className="font-bold text-foreground tabular-nums text-sm">
              {current} {current === 1 ? t.streak.dinner : t.streak.dinners}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-muted/60 p-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-blue-500 shrink-0" />
              <span className="font-semibold text-foreground">{t.streak.activeShields}</span>
            </div>
            <span className="font-bold text-blue-600 dark:text-blue-400 tabular-nums text-sm">
              {shields} {shields === 1 ? t.streak.shield : t.streak.shields}
            </span>
          </div>

          {/* Next shield progress */}
          <div className="rounded-2xl border border-border/80 bg-background/50 p-3">
            <div className="flex justify-between text-xs mb-2">
              <span className="text-muted-foreground font-medium">{t.streak.nextShield}</span>
              <span className="font-bold text-foreground">
                {t.streak.cooksCount.replace("{count}", String(nextShieldProgress))}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-300 rounded-full"
                style={{ width: `${(nextShieldProgress / 3) * 100}%` }}
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed pt-1 flex items-start gap-1.5">
            <Shield className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
            <span>
              <strong>{t.streak.shieldProtectionTitle}</strong> {t.streak.shieldProtectionDesc}
            </span>
          </p>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full py-2.5 mt-2 rounded-2xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all active:scale-95 cursor-pointer text-center"
          >
            {t.streak.gotIt}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
