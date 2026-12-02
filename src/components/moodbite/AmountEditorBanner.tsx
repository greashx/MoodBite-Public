import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Check } from "lucide-react";
import { triggerLightHaptic } from "@/lib/native/haptics";
import { useTranslation } from "@/lib/i18n";

export interface AmountEditorBannerProps {
  isOpen: boolean;
  itemName: string;
  category?: string | undefined;
  initialAmount?: string | undefined;
  onSave: (amount: string) => void;
  onClose: () => void;
}

import { getCategoryAwarePresets } from "./amountEditorHelpers";

export function AmountEditorBanner({
  isOpen,
  itemName,
  category,
  initialAmount = "",
  onSave,
  onClose,
}: AmountEditorBannerProps) {
  const { t, ti, tPreset } = useTranslation();
  const [amount, setAmount] = useState(initialAmount);
  const inputRef = useRef<HTMLInputElement>(null);

  const presets = getCategoryAwarePresets(itemName, category);

  useEffect(() => {
    if (isOpen) {
      setAmount(initialAmount || "");
      // Auto-focus after slide animation starts
      const timer = setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 50);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen, initialAmount]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    void triggerLightHaptic();
    onSave(amount.trim());
    onClose();
  };

  const handleQuickApply = (preset: string) => {
    void triggerLightHaptic();
    setAmount(preset);
    onSave(preset);
    onClose();
  };

  const handleClear = () => {
    void triggerLightHaptic();
    setAmount("");
    onSave("");
    onClose();
  };

  const amountTitle = t.pantry.amountFor.split("{item}");

  const content = (
    <>
      {/* Dimmed interactive backdrop scrim with blur */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Mobile Ergonomic Bottom Sheet Dialog with 100% Solid Card Background */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.pantry.amountFor.replace("{item}", ti(itemName))}
        className="fixed bottom-0 inset-x-0 z-50 max-w-[430px] sm:max-w-lg mx-auto p-4 sm:p-5 pb-[max(env(safe-area-inset-bottom),18px)] bg-card border-t sm:border border-border shadow-2xl rounded-t-3xl animate-in slide-in-from-bottom duration-200"
      >
        <div className="max-w-md mx-auto space-y-3">
          {/* Ergonomic Mobile Drag Handle Affordance */}
          <div
            className="w-10 h-1 bg-muted-foreground/30 rounded-full mx-auto -mt-1 mb-2.5"
            aria-hidden="true"
          />

          {/* Header */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-foreground truncate">
                {amountTitle[0]}
                <span className="text-primary">{ti(itemName)}</span>
                {amountTitle[1] || ""}
              </h3>
              <p className="text-[11px] text-muted-foreground truncate">{t.pantry.amountHint}</p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {initialAmount && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-xs text-muted-foreground hover:text-destructive px-2 py-1 transition-colors rounded cursor-pointer shrink-0"
                >
                  {t.common.clearAll}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t.common.close}
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Input & Save Form */}
          <form onSubmit={handleSubmit} className="flex gap-2 min-w-0">
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="done"
              inputMode="text"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={t.pantry.amountHint}
              className="flex h-10 w-full min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm shadow-2xs placeholder:text-muted-foreground placeholder:truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:border-primary transition-all"
            />
            <button
              type="submit"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs sm:text-sm font-bold text-primary-foreground shadow-sm hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Check size={14} />
              {t.common.save}
            </button>
          </form>

          {/* Quick-Tap Category-Aware Presets with Horizontal Scroll Fade Indicators */}
          <div className="relative">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider shrink-0 mr-0.5">
                {t.pantry.quickLabel}
              </span>
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleQuickApply(preset)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium border transition-all cursor-pointer ${
                    amount.trim().toLowerCase() === preset.toLowerCase()
                      ? "bg-primary/15 text-primary border-primary/30 font-semibold"
                      : "bg-muted/50 hover:bg-muted text-foreground/80 border-border/70 hover:border-primary/30"
                  }`}
                >
                  {tPreset(preset)}
                </button>
              ))}
            </div>
            {/* Horizontal scroll right fade indicator to prevent abrupt preset clipping */}
            <div
              className="pointer-events-none absolute right-0 top-0 bottom-1 w-6 bg-gradient-to-l from-card to-transparent"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    </>
  );

  return typeof document !== "undefined" && document.body
    ? createPortal(content, document.body)
    : content;
}
