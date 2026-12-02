import { useState, useRef, useEffect, type KeyboardEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Plus,
  Sparkles,
  AlertCircle,
  ShoppingBag,
  Calendar,
  Mic,
  Search,
  Check,
} from "lucide-react";
import { AmountEditorBanner } from "./AmountEditorBanner";
import {
  STAPLE_CATEGORIES,
  COMMON_STAPLES,
  isDistinctProduceCollision,
  matchesStaple,
  getIngredientPantryCategory,
  groupPantryItemsByCategory,
  type StapleCategoryMeta,
  type StapleCategoryType,
} from "./quickPantryStaples";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n";
import type { PantryItem, UserPreferences } from "@/lib/moodbite/types";
import { getPreferences } from "@/services/storageService";
import { classifyIngredient } from "@/lib/moodbite/ingredientNormalizer";
import { isIngredientDietaryBlocked } from "@/lib/moodbite/allergenSafety";
import {
  assessItemPerishability,
  cycleFreshnessModifier,
} from "@/lib/moodbite/perishabilityEngine";
import {
  extractSpokenQuantityAndIngredient,
  combinePantryAmounts,
} from "@/services/pantryIntakeService";

interface QuickPantryInputProps {
  items: PantryItem[];
  onChange: (items: PantryItem[]) => void;
  onOpenStarterKits?: () => void;
  onPlanThreeNights?: () => void;
  onVoiceDump?: () => void;
  hideTitle?: boolean;
}

export function QuickPantryInput({
  items,
  onChange,
  onOpenStarterKits,
  onPlanThreeNights,
  onVoiceDump,
  hideTitle = false,
}: QuickPantryInputProps) {
  const { t, ti, tc } = useTranslation();
  const [draft, setDraft] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editAmount, setEditAmount] = useState<string>("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<StapleCategoryType | "all">("all");
  const [pickerSearch, setPickerSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const pickerDialogRef = useRef<HTMLDivElement>(null);
  const pickerSearchRef = useRef<HTMLInputElement>(null);
  const pickerTriggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const prevOverflow = typeof document !== "undefined" ? document.body.style.overflow : "";
    if (typeof document !== "undefined") {
      document.body.style.overflow = "hidden";
    }
    const focusTimer = setTimeout(() => {
      pickerSearchRef.current?.focus();
    }, 20);

    const handleGlobalKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setPickerOpen(false);
        return;
      }
      if (e.key === "Tab" && pickerDialogRef.current && typeof document !== "undefined") {
        const focusables = Array.from(
          pickerDialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;
        if (!active || !pickerDialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
          return;
        }
        if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleGlobalKeyDown);
      if (typeof document !== "undefined") {
        document.body.style.overflow = prevOverflow;
      }
      if (pickerTriggerRef.current && pickerTriggerRef.current.isConnected) {
        pickerTriggerRef.current.focus();
      }
    };
  }, [pickerOpen]);

  const handleOpenPicker = (category: StapleCategoryType | "all" = "all") => {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      pickerTriggerRef.current = document.activeElement;
    }
    setPickerCategory(category);
    setPickerSearch("");
    setPickerOpen(true);
  };

  const getCategoryAddedCount = (catId: StapleCategoryType) => {
    const catStaples = COMMON_STAPLES.filter((s) => s.category === catId);
    return items.filter((item) => catStaples.some((s) => matchesStaple(item.name, s.name))).length;
  };

  const getCategoryPreview = (cat: StapleCategoryMeta) => {
    const catStaples = COMMON_STAPLES.filter((s) => s.category === cat.id);
    const addedInCat = items
      .filter((item) => catStaples.some((s) => matchesStaple(item.name, s.name)))
      .map((item) => ti(item.name));
    if (addedInCat.length > 0) {
      return (
        addedInCat.slice(0, 2).join(", ") +
        (addedInCat.length > 2 ? ` +${addedInCat.length - 2}` : "")
      );
    }
    return (
      catStaples
        .slice(0, 3)
        .map((s) => ti(s.name))
        .join(", ") + "..."
    );
  };

  const filteredStaples = COMMON_STAPLES.filter((staple) => {
    if (pickerCategory !== "all" && staple.category !== pickerCategory) {
      return false;
    }
    if (pickerSearch.trim()) {
      const q = pickerSearch.toLowerCase().trim();
      return staple.name.toLowerCase().includes(q) || ti(staple.name).toLowerCase().includes(q);
    }
    return true;
  });

  const handleUpdateAmount = (index: number, amount: string) => {
    const trimmed = amount.trim();
    const nextItems = items.map((item, i) =>
      i === index ? { ...item, amount: trimmed || undefined } : item,
    );
    onChange(nextItems);
    setEditingIndex(null);
  };

  const addSingleIngredient = (rawName: string, currentList: PantryItem[]): PantryItem[] => {
    const trimmed = rawName.trim();
    if (!trimmed) return currentList;

    // Parse inline quantities if typed (e.g. "500g chicken breast", "3 cloves garlic")
    const parsed = extractSpokenQuantityAndIngredient(trimmed);
    const effectiveName = (parsed.amount && parsed.name ? parsed.name : trimmed).trim();
    const extractedAmount = parsed.amount;

    const existingIdx = currentList.findIndex(
      (i) =>
        !isDistinctProduceCollision(i.name, effectiveName) && matchesStaple(i.name, effectiveName),
    );
    if (existingIdx >= 0) {
      if (extractedAmount) {
        return currentList.map((item, idx) =>
          idx === existingIdx
            ? { ...item, amount: combinePantryAmounts(item.amount, extractedAmount) }
            : item,
        );
      }
      return currentList;
    }

    const classification = classifyIngredient(effectiveName);
    if (classification.isInedible && typeof window !== "undefined") {
      toast.warning(t.pantry.inedibleWarningToast.replace("{item}", effectiveName));
    }

    const prefs = typeof window !== "undefined" ? getPreferences() : null;
    const isBlocked = isIngredientDietaryBlocked(
      classification.canonicalName || effectiveName,
      prefs?.excludedAllergens || [],
      prefs?.customDietaryBlocks || [],
    );

    const newItem: PantryItem = {
      name: effectiveName,
      amount: extractedAmount,
      isInedible: Boolean(classification.isInedible),
      isDietaryBlocked: isBlocked,
      suggestedCorrection:
        classification.status === "typo" ? classification.suggestedCorrection : undefined,
      addedAt: new Date().toISOString(),
    };

    return [...currentList, newItem];
  };

  const handleAddTokens = (text: string) => {
    const tokens = text
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length === 0) return;

    let updated = [...items];
    for (const token of tokens) {
      updated = addSingleIngredient(token, updated);
    }

    onChange(updated);
    setDraft("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      handleAddTokens(draft);
    }
  };

  const handleToggleStaple = (stapleName: string) => {
    const existsIndex = items.findIndex(
      (i) => !isDistinctProduceCollision(i.name, stapleName) && matchesStaple(i.name, stapleName),
    );
    if (existsIndex >= 0) {
      const itemToDelete = items[existsIndex];
      if (itemToDelete && isDistinctProduceCollision(itemToDelete.name, stapleName)) {
        return;
      }
      const next = items.filter((_, idx) => idx !== existsIndex);
      onChange(next);
    } else {
      const next = addSingleIngredient(stapleName, items);
      onChange(next);
    }
  };

  const handleRemoveItem = (index: number) => {
    const next = items.filter((_, idx) => idx !== index);
    onChange(next);
  };

  const handleCycleFreshness = (index: number) => {
    const next = items.map((item, idx) =>
      idx === index ? { ...item, freshness: cycleFreshnessModifier(item.freshness) } : item,
    );
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {/* Header with Title and Clear Action */}
      {!hideTitle ? (
        <div className="flex items-center justify-between">
          <div>
            <label className="text-base font-semibold text-foreground flex items-center gap-1.5">
              {t.wizard.whatsInYourKitchen}
            </label>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
            >
              {t.pantry.clearAll}
            </button>
          )}
        </div>
      ) : (
        items.length > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-xs text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
            >
              {t.pantry.clearAll} ({items.length})
            </button>
          </div>
        )
      )}

      {/* Input Field */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAddTokens(draft);
        }}
      >
        <div className="flex gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            {/* placeholder="e.g. chicken, broccoli, garlic..." */}
            <input
              id="pantry-input"
              ref={inputRef}
              type="text"
              enterKeyHint="done"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.pantry.searchPlaceholder}
              className="w-full min-w-0 pl-3.5 pr-14 py-2.5 rounded-2xl border border-border/80 bg-card text-foreground font-medium shadow-xs placeholder:text-muted-foreground/60 placeholder:truncate text-sm focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary transition-all"
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1 shrink-0">
              {onVoiceDump && (
                <button
                  type="button"
                  onClick={onVoiceDump}
                  title={t.pantry.voiceInput}
                  className="p-1.5 rounded-xl text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
                  aria-label={t.pantry.voiceInput}
                >
                  <Mic className="w-4 h-4 text-primary" />
                </button>
              )}
            </div>
          </div>
          <button
            type="submit"
            onClick={() => handleAddTokens(draft)}
            disabled={!draft.trim()}
            className="px-4 py-2.5 rounded-2xl bg-primary text-primary-foreground font-semibold text-sm hover:opacity-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 shrink-0 active:scale-95 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t.pantry.addBtn}</span>
          </button>
        </div>
      </form>

      {/* Selected Items Badges (Click to edit amount) */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {items.map((item, index) => {
            const rawTitleCase = item.name.replace(/\b\w/g, (c) => c.toUpperCase());
            const localizedName = ti(item.name);
            const displayName =
              localizedName !== item.name
                ? localizedName.charAt(0).toUpperCase() + localizedName.slice(1)
                : rawTitleCase;
            const cleanAmount = item.amount
              ? item.amount
                  .replace(
                    new RegExp(
                      `\\s*\\b${item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b$`,
                      "i",
                    ),
                    "",
                  )
                  .trim() || item.amount
              : undefined;
            const perishability = !item.isInedible ? assessItemPerishability(item) : null;
            return (
              <div
                key={`${item.name}-${index}`}
                className={`chip-pop-in inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all max-w-full min-w-0 shadow-2xs ${
                  item.isInedible
                    ? "bg-destructive/15 text-destructive border border-destructive/30"
                    : item.isDietaryBlocked || perishability?.isExpiredRollover
                      ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30"
                      : "bg-card text-foreground border border-border/80 hover:border-primary/40"
                }`}
              >
                {item.isInedible && <AlertCircle className="w-3 h-3 text-destructive shrink-0" />}
                {!item.isInedible && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCycleFreshness(index);
                    }}
                    title={t.pantry.cycleFreshnessTitle}
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                      item.itemState === "cooked_rollover"
                        ? "bg-primary/15 text-primary border border-primary/30"
                        : perishability?.badgeType === "use_tonight"
                          ? "bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/35"
                          : perishability?.badgeType === "peak_window"
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25"
                            : perishability?.badgeType === "frozen"
                              ? "bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-500/25"
                              : "bg-muted/70 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {item.itemState === "cooked_rollover"
                      ? t.pantry.badgeMorph
                      : perishability?.badgeType === "use_tonight"
                        ? t.pantry.badgeTonight
                        : perishability?.badgeType === "peak_window"
                          ? t.pantry.badgePeak
                          : perishability?.badgeType === "frozen"
                            ? t.pantry.badgeFrozen
                            : "•"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingIndex(index)}
                  className="flex items-center gap-1.5 hover:text-primary transition-colors cursor-pointer text-left min-w-0"
                  title={t.pantry.clickToSpecifyAmount}
                >
                  <span className="truncate">{displayName}</span>
                  {cleanAmount && (
                    <span className="text-[10px] font-mono font-semibold bg-secondary px-1.5 py-0.5 rounded-md text-muted-foreground border border-border/50 shrink-0">
                      {cleanAmount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveItem(index);
                  }}
                  className="p-0.5 text-muted-foreground hover:text-foreground active:scale-90 transition-all ml-0.5 cursor-pointer shrink-0 rounded-full"
                  aria-label={t.pantry.removeItemAria.replace("{item}", item.name)}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Educational Single-Item Threshold Prompt: A real meal requires >= 2 ingredients */}
      {items.length === 1 && (
        <div className="editorial-well p-3 rounded-2xl flex items-center gap-2.5 text-xs text-amber-900/90 dark:text-amber-200/90 border border-amber-500/30 bg-amber-500/10 animate-in fade-in duration-200">
          <div className="h-6 w-6 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <AlertCircle className="w-3.5 h-3.5" />
          </div>
          <span className="leading-snug flex-1 min-w-0">{t.pantry.singleItemPrompt}</span>
        </div>
      )}

      {/* Mobile Bottom Sheet Amount Editor with Smart Category Presets */}
      {editingIndex !== null && items[editingIndex] && (
        <AmountEditorBanner
          isOpen={true}
          itemName={ti(items[editingIndex].name)}
          category={getIngredientPantryCategory(items[editingIndex].name)}
          initialAmount={items[editingIndex].amount || ""}
          onSave={(amt) => handleUpdateAmount(editingIndex, amt)}
          onClose={() => setEditingIndex(null)}
        />
      )}

      {/* Quick Tap 2x2 Category Cards Launcher */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-w-0">
          <span className="editorial-kicker shrink-0">{t.pantry.quickAddStaples}:</span>
          <button
            type="button"
            onClick={() => handleOpenPicker("all")}
            className="text-xs font-semibold text-primary hover:opacity-80 flex items-center gap-1 cursor-pointer transition-opacity shrink-0 ml-auto"
          >
            <span>{t.pantry.browseStaples}</span>
            <span aria-hidden="true">&rarr;</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {STAPLE_CATEGORIES.map((cat) => {
            const addedCount = getCategoryAddedCount(cat.id);
            const previewText = getCategoryPreview(cat);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleOpenPicker(cat.id)}
                className={`editorial-card group flex flex-col text-left p-3.5 rounded-2xl transition-all duration-200 hover:border-primary/40 active:scale-[0.98] cursor-pointer min-w-0 ${
                  addedCount > 0 ? "ring-1 ring-primary/20 border-primary/30" : ""
                }`}
              >
                <div className="flex items-center justify-between mb-2 w-full">
                  <span
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-secondary/85 border border-border/60 text-lg transition-transform duration-200 group-hover:scale-105 shrink-0"
                    role="img"
                    aria-label={tc(cat.id)}
                  >
                    {cat.emoji}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors shrink-0 ${
                      addedCount > 0
                        ? "bg-primary/10 text-primary border border-primary/25"
                        : "bg-secondary text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary"
                    }`}
                  >
                    {addedCount > 0 ? `${addedCount} ✓` : `+ ${t.pantry.addBtn}`}
                  </span>
                </div>
                <div className="font-sans font-semibold text-xs sm:text-[13px] text-foreground leading-snug break-words min-w-0">
                  {tc(cat.id)}
                </div>
                <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5 min-w-0 leading-normal">
                  {previewText}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dedicated Pantry Picker Modal / Bottom Sheet */}
      {pickerOpen &&
        (() => {
          const pickerModal = (
            <div
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end sm:justify-center sm:items-center p-0 sm:p-4 animate-in fade-in duration-200"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPickerOpen(false);
              }}
            >
              <div
                ref={pickerDialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="pantry-picker-title"
                className="w-full max-w-[430px] sm:max-w-lg mx-auto bg-card rounded-t-3xl sm:rounded-3xl border-t sm:border border-border shadow-2xl flex flex-col max-h-[85dvh] sm:max-h-[82vh] overflow-hidden animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200"
              >
                {/* Mobile Drag Indicator */}
                <div className="w-10 h-1 bg-muted-foreground/30 rounded-full mx-auto mt-2.5 mb-1 sm:hidden shrink-0" />

                {/* Header */}
                <div className="p-4 pb-3.5 border-b border-border/60 shrink-0">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3
                        id="pantry-picker-title"
                        className="font-display text-base font-bold text-foreground"
                      >
                        {t.pantry.pantryPickerTitle}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t.pantry.pantryPickerSubtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(false)}
                      className="p-1.5 rounded-full bg-secondary/80 hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      aria-label={t.pantry.closePantryPickerAria}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Real-time search bar */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={pickerSearchRef}
                      type="text"
                      placeholder={t.pantry.searchStaplesPlaceholder}
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      className="w-full pl-9 pr-8 py-2 editorial-well rounded-xl text-xs font-medium text-foreground placeholder:text-muted-foreground placeholder:truncate focus:outline-none focus:ring-1 focus:ring-primary focus:bg-card transition-all"
                    />
                    {pickerSearch && (
                      <button
                        type="button"
                        onClick={() => setPickerSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-muted-foreground hover:text-foreground rounded-full cursor-pointer"
                        aria-label={t.pantry.clearSearchAria}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Category Filter Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pt-3 pb-0.5 no-scrollbar">
                    {[
                      { id: "all" as const, label: t.pantry.allTab, emoji: "✨" },
                      { id: "protein" as const, label: tc("protein"), emoji: "🍗" },
                      { id: "veggies" as const, label: tc("veggies"), emoji: "🥬" },
                      { id: "carbs" as const, label: tc("carbs"), emoji: "🍚" },
                      { id: "staples" as const, label: tc("staples"), emoji: "🧀" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPickerCategory(tab.id)}
                        className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1 shrink-0 ${
                          pickerCategory === tab.id
                            ? "bg-foreground text-background shadow-xs"
                            : "bg-secondary/80 text-muted-foreground hover:bg-secondary hover:text-foreground border border-border/50"
                        }`}
                      >
                        <span className="text-xs">{tab.emoji}</span>
                        <span>{tab.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Scrollable Item Chips Grid */}
                <div className="p-3.5 sm:p-4 overflow-y-auto max-h-[52vh] flex-1 bg-background/40">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {filteredStaples.map((staple) => {
                      const isSelected = items.some((i) => matchesStaple(i.name, staple.name));
                      return (
                        <button
                          key={staple.name}
                          type="button"
                          onClick={() => handleToggleStaple(staple.name)}
                          className={`flex items-center justify-between px-2.5 py-2 sm:p-2.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary shadow-xs"
                              : "bg-card hover:bg-secondary/60 text-foreground border-border/80 hover:border-primary/35 shadow-2xs"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 pr-1">
                            <span className="text-sm shrink-0">{staple.emoji}</span>
                            <span className="truncate text-left leading-tight">
                              {ti(staple.name)}
                            </span>
                          </div>
                          <div
                            className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            {isSelected ? (
                              <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3 stroke-[3]" />
                            ) : (
                              <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {filteredStaples.length === 0 && (
                    <div className="py-10 text-center space-y-1">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {t.pantry.noMatchingStaples.replace("{query}", pickerSearch)}
                      </p>
                      <p className="text-[11px] text-muted-foreground/80">
                        {t.pantry.typeDirectlyHint}
                      </p>
                    </div>
                  )}
                </div>

                {/* Sticky Bottom Actions Bar */}
                <div className="p-3.5 px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-border/70 bg-card flex items-center justify-between gap-3 shrink-0">
                  <div className="text-xs text-muted-foreground">
                    {t.pantry.inPantryCount.replace("{count}", String(items.length))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(false)}
                    className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs shadow-xs hover:opacity-95 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {t.common.done} ({items.length})
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );

          return typeof document !== "undefined" && document.body
            ? createPortal(pickerModal, document.body)
            : pickerModal;
        })()}

      {/* Zero Inventory Skip & Starter Kits Helper */}
      {items.length === 0 && (
        <div className="editorial-card p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="h-7 w-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
            </div>
            <span className="leading-snug break-words">{t.pantry.zeroInventoryHint}</span>
          </div>
          <div className="flex items-center flex-wrap gap-2 shrink-0 self-end sm:self-auto">
            {onOpenStarterKits && (
              <button
                type="button"
                onClick={onOpenStarterKits}
                className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-semibold text-xs hover:bg-primary/15 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                <span>{t.pantry.kitsBtn}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
