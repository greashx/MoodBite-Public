import React, { useEffect, useState } from "react";
import { Check, X, Plus, Mic } from "lucide-react";
import type { IntakeItemReview } from "@/services/pantryIntakeService";
import type { PantryItem } from "@/lib/moodbite/types";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";
import { useTranslation } from "@/lib/i18n";

interface PantryIngredientReviewModalProps {
  isOpen: boolean;
  initialItems: IntakeItemReview[];
  onClose: () => void;
  onConfirmAdd: (confirmedItems: PantryItem[]) => void;
}

export function PantryIngredientReviewModal({
  isOpen,
  initialItems,
  onClose,
  onConfirmAdd,
}: PantryIngredientReviewModalProps) {
  const { t, ti } = useTranslation();
  const [items, setItems] = useState<IntakeItemReview[]>(initialItems);
  const [customDraft, setCustomDraft] = useState("");

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleItem = (index: number) => {
    triggerLightHaptic();
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, isSelected: !item.isSelected } : item)),
    );
  };

  const handleSelectAll = (select: boolean) => {
    triggerLightHaptic();
    setItems((prev) => prev.map((item) => ({ ...item, isSelected: select })));
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customDraft.trim();
    if (!trimmed) return;

    triggerLightHaptic();
    setItems((prev) => [
      ...prev,
      {
        name: trimmed,
        confidence: "high",
        category: "Custom",
        isSelected: true,
      },
    ]);
    setCustomDraft("");
  };

  const selectedCount = items.filter((i) => i.isSelected).length;

  const handleConfirm = () => {
    triggerMediumHaptic();
    const confirmed: PantryItem[] = items
      .filter((i) => i.isSelected)
      .map((i) => ({
        name: i.name,
        amount: i.amount || undefined,
      }));
    onConfirmAdd(confirmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl my-auto animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Mic className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-foreground">
                  {t.pantry.reviewSpokenTitle}
                </h3>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                  {t.pantry.detectedCount.replace("{count}", String(items.length))}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t.pantry.reviewSpokenSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-muted-foreground hover:text-foreground transition-colors"
            aria-label={t.common.close}
          >
            <X size={18} />
          </button>
        </div>

        {/* Quick Batch Select / Deselect */}
        <div className="flex items-center justify-between py-3 text-xs text-muted-foreground">
          <span>
            {t.pantry.selectedCountOfTotal
              .replace("{selected}", String(selectedCount))
              .replace("{total}", String(items.length))}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleSelectAll(true)}
              className="text-xs font-semibold text-primary hover:underline"
            >
              {t.common.selectAll}
            </button>
            <span className="text-border">•</span>
            <button
              type="button"
              onClick={() => handleSelectAll(false)}
              className="text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              {t.common.clearAll}
            </button>
          </div>
        </div>

        {/* Detected Item Chips Grid */}
        <div className="max-h-64 overflow-y-auto pr-1 flex flex-wrap gap-2 py-2">
          {items.map((item, idx) => {
            return (
              <button
                key={`${item.name}-${idx}`}
                type="button"
                onClick={() => toggleItem(idx)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all border ${
                  item.isSelected
                    ? "bg-primary/10 border-primary text-foreground shadow-xs font-semibold"
                    : "bg-muted/40 border-border/70 text-muted-foreground hover:bg-muted opacity-60"
                }`}
              >
                <div
                  className={`flex h-4 w-4 items-center justify-center rounded-md border text-[10px] ${
                    item.isSelected
                      ? "bg-primary border-primary text-primary-foreground"
                      : "border-muted-foreground/40 bg-card"
                  }`}
                >
                  {item.isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                </div>
                <span>{ti(item.name)}</span>
                {item.amount && (
                  <span className="text-[10px] text-muted-foreground">({item.amount})</span>
                )}
                {item.confidence === "medium" && (
                  <span className="text-[9px] rounded-sm bg-amber-500/10 text-amber-600 dark:text-amber-400 px-1 py-0.2">
                    {t.pantry.verifyConfidenceBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Quick Add Another Custom Field */}
        <form
          onSubmit={handleAddCustom}
          className="mt-3 pt-3 border-t border-border flex items-center gap-2"
        >
          <input
            type="text"
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            placeholder={t.pantry.addExtraItemPlaceholder}
            className="flex-1 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
          />
          <button
            type="submit"
            disabled={!customDraft.trim()}
            className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-accent disabled:opacity-40 transition-colors shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>

        {/* Actions */}
        <div className="mt-5 flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-border py-3 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedCount === 0}
            className="flex-2 rounded-2xl bg-primary py-3 text-xs font-bold text-primary-foreground shadow-md transition-all hover:bg-primary/90 active:scale-95 disabled:opacity-50"
          >
            {t.pantry.addToPantryCount.replace("{count}", String(selectedCount))}
          </button>
        </div>
      </div>
    </div>
  );
}
