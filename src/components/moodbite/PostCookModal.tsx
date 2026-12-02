import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Star,
  CheckCircle2,
  Clock,
  Sparkles,
  Share2,
  Bookmark,
  BookmarkCheck,
  RotateCcw,
  Check,
  Copy,
  ChefHat,
  Flame,
  X,
  ArrowRight,
  ArrowLeft,
  Minus,
  Plus,
  Scale,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n";
import type {
  DishConcept,
  TierId,
  ExecutionMetrics,
  SavedRecipeRecord,
  PantryItem,
} from "@/lib/moodbite/types";
import {
  saveRecipeToHistory,
  updatePreferencesFromCook,
  getPreferences,
} from "@/services/storageService";
import { LocalRepository } from "@/services/localRepository";
import type { CookEvent } from "@/lib/moodbite/cookSessionEngine";
import { useHardwareBackButton } from "@/lib/native/backButton";
import { subtractQuantities, parseQuantity } from "@/utils/quantityDeduction";
import { isIngredientMatch } from "@/lib/moodbite/multiDayPlanner";
import {
  estimateCookRescueValue,
  formatRescuedCurrency,
  formatRescuedWeight,
  recordWasteLedgerCook,
} from "@/lib/moodbite/wasteLedgerEngine";
import { createRolloverPantryItem } from "@/lib/moodbite/rolloverMorphEngine";

interface PostCookModalProps {
  isOpen: boolean;
  dish: DishConcept;
  tier: TierId;
  executionMetrics?: ExecutionMetrics | undefined;
  onClose: () => void;
  onFinish: () => void;
}

export function PostCookModal({
  isOpen,
  dish,
  tier,
  executionMetrics,
  onClose,
  onFinish,
}: PostCookModalProps) {
  const { lang, t, ti } = useTranslation();
  const currentTierData = dish?.tiers?.[tier] || dish?.tiers?.basic || dish?.tiers?.lazy;

  // 1. Taste rating
  const [tasteRating, setTasteRating] = useState<number>(5);
  // 2. Difficulty
  const [difficulty, setDifficulty] = useState<"easy" | "just_right" | "hard">("just_right");
  // 3. Time accuracy
  const [timeAccuracy, setTimeAccuracy] = useState<"faster" | "on_time" | "longer">("on_time");
  // 4. Saved to weeknight staples
  const [isSavedStaple, setIsSavedStaple] = useState<boolean>(true);
  const [copiedShareCard, setCopiedShareCard] = useState<boolean>(false);
  const [activePantry] = useState<PantryItem[]>(() => LocalRepository.getActivePantrySync());

  // 5. 1-Tap Depletion Statuses with Recipe-First Default
  const [depletions, setDepletions] = useState<
    Record<string, "recipe" | "all" | "half" | "still_have" | "unsure" | string>
  >(() => {
    const initial: Record<string, "recipe" | "all" | "half" | "still_have" | "unsure" | string> =
      {};
    (currentTierData?.ingredients || []).forEach((ing) => {
      initial[ing.name] = "recipe";
    });
    return initial;
  });

  interface CustomUsageModalState {
    ingredientName: string;
    pantryAmountStr: string;
    recipeAmountStr: string;
    unit: string;
    usedValue: number;
    pantryValue: number;
  }
  const [customModalState, setCustomModalState] = useState<CustomUsageModalState | null>(null);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [step, setStep] = useState<1 | 2>(1);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const prevOverflow = typeof document !== "undefined" ? document.body.style.overflow : "";
    if (typeof document !== "undefined") {
      document.body.style.overflow = "hidden";
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || isSubmitting) return;
      if (customModalState) {
        setCustomModalState(null);
        return;
      }
      if (step === 2) {
        setStep(1);
        return;
      }
      onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (typeof document !== "undefined") {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [isOpen, isSubmitting, customModalState, step]);

  // Intercept hardware back button: close custom modal if open, go back to step 1 if on step 2, otherwise complete cleanly
  useHardwareBackButton(
    () => {
      if (isSubmitting) return true;
      if (customModalState) {
        setCustomModalState(null);
        return true;
      }
      if (step === 2) {
        setStep(1);
        return true;
      }
      void handleComplete();
      return true;
    },
    isOpen,
    25,
  );

  if (!isOpen || !dish || !currentTierData) return null;

  const userPrefs = getPreferences();
  const rescueEstimate = estimateCookRescueValue(
    currentTierData.ingredients || [],
    depletions,
    activePantry,
  );
  const formattedRescuedMoney = formatRescuedCurrency(
    rescueEstimate.valueSavedUsd,
    lang,
    userPrefs.currencyPreference || "auto",
  );
  const formattedRescuedWeight = formatRescuedWeight(rescueEstimate.gramsRescued, lang);

  const handleComplete = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    recordWasteLedgerCook(dish.title, rescueEstimate);

    // Construct SavedRecipeRecord
    const record: SavedRecipeRecord = {
      id: `rec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      dishTitle: dish.title,
      selectedTier: tier,
      tierData: currentTierData,
      servings: dish.servings || 2,
      dateCooked: new Date().toISOString(),
      execution: executionMetrics,
      vibeTags: dish.vibeTags || [],
      userCategories: isSavedStaple ? ["Weeknight Staples"] : [],
      isFavorite: isSavedStaple,
      rescuedValueUsd: rescueEstimate.valueSavedUsd,
      rescuedGrams: rescueEstimate.gramsRescued,
      feedbackRating: {
        hadAllIngredients: true,
        effortMatch: difficulty === "just_right" ? "spot_on" : difficulty,
        makeAgain: tasteRating >= 4,
        execution: executionMetrics,
      },
    };

    saveRecipeToHistory(record);
    updatePreferencesFromCook(record);

    // Save depletions to active CookSession, record completion, deduct from pantry, and archive
    try {
      const recipeIngs = currentTierData.ingredients.map((i) => ({
        name: i.name,
        amount: i.amount,
      }));
      const session = await LocalRepository.getActiveCookSession();
      if (session) {
        const events: CookEvent[] = Object.entries(depletions).map(([ingredientId, status]) => ({
          type: "INGREDIENT_CONFIRMED_USED",
          ingredientId,
          status: status as "all" | "half" | "still_have" | "unsure",
        }));
        if (events.length > 0) {
          await LocalRepository.appendCookEvents(session.id, events);
        }
        await LocalRepository.recordSessionComplete(session.id, {
          depletions,
          recipeIngredients: recipeIngs,
        });
        await LocalRepository.clearActiveCookSession();
      } else {
        await LocalRepository.deductFromActivePantry(depletions, recipeIngs);
      }

      // Stage neutral cooked rollover base into active pantry with 72h USDA expiration if enabled
      if (dish.rolloverStaging) {
        const rolloverItem = createRolloverPantryItem(dish.rolloverStaging, dish.title);
        const currentStock = LocalRepository.getActivePantrySync();
        const deduplicated = currentStock.filter(
          (p) =>
            !(
              p.itemState === "cooked_rollover" &&
              p.name.toLowerCase() === rolloverItem.name.toLowerCase()
            ),
        );
        await LocalRepository.saveActivePantry([rolloverItem, ...deduplicated]);
      }
    } catch (err) {
      console.warn("Failed to finalize post-cook session:", err);
    }

    toast.success(t.postCook.saveSuccess || "Dinner saved! Great job cooking tonight 🎉");
    onFinish();
  };

  const handleCopyCard = async () => {
    const summary = `🍳 Cooked with MoodBite: ${dish.title} (${tier.toUpperCase()} Mode)
⏱️ Time: ${currentTierData.timeEstimate || "20 mins"}
⭐ Taste: ${"⭐".repeat(tasteRating)}
${dish.vibeTags?.length ? `Vibe: #${dish.vibeTags.join(" #")}` : ""}`;

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
        setCopiedShareCard(true);
        toast.success(t.postCook.copiedCard || "Cook card copied to clipboard!");
        setTimeout(() => setCopiedShareCard(false), 2500);
      } else {
        toast.error(t.postCook.copyCardFailedToast);
      }
    } catch {
      toast.error(t.postCook.copyCardFailedToast);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="post-cook-modal-title"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-200"
    >
      <div className="editorial-card w-full max-w-lg rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden relative animate-in zoom-in-95 duration-150">
        {/* Sticky Celebration Header */}
        <div className="p-5 sm:p-6 pb-4 border-b border-border/50 shrink-0 text-center relative bg-card">
          {/* Back button on Step 2 */}
          {step === 2 && (
            <button
              type="button"
              onClick={() => setStep(1)}
              aria-label={t.postCook.backToRatingsAria}
              className="absolute left-4 top-4 p-2 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/80 transition-colors cursor-pointer"
            >
              <ArrowLeft size={20} />
            </button>
          )}

          {/* Close Button */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t.postCook.closeDialogAria}
              className="absolute right-4 top-4 p-2 text-muted-foreground hover:text-foreground rounded-full hover:bg-muted/80 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          )}

          <div className="w-12 h-12 mx-auto rounded-2xl bg-primary/12 border border-primary/25 text-primary flex items-center justify-center shadow-2xs mb-2.5">
            <ChefHat className="w-6 h-6" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider mb-1.5 bg-primary/10 text-primary border border-primary/20">
            {step === 1 ? t.postCook.step1Badge : t.postCook.step2Badge}
          </div>

          <h2
            id="post-cook-modal-title"
            className="font-display text-xl sm:text-2xl font-bold tracking-tight text-foreground"
          >
            {step === 1 ? t.postCook.title : t.postCook.depletionHeading}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground truncate px-4 mt-0.5">
            {step === 1 ? (
              <>
                {t.postCook.justCookedPrefix}{" "}
                <span className="font-display italic font-semibold text-foreground">
                  {dish.title}
                </span>
              </>
            ) : (
              <>
                {t.postCook.deductingPrefix}{" "}
                <span className="font-display italic font-semibold text-foreground">
                  {dish.title}
                </span>
              </>
            )}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            {rescueEstimate.gramsRescued > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                <span>🌱</span>
                <span>
                  {t.postCook.rescuedTonightLabel
                    .replace("{value}", formattedRescuedMoney)
                    .replace("{weight}", formattedRescuedWeight)}
                </span>
              </div>
            )}
            {dish.rolloverStaging && (
              <div
                data-testid="rollover-staged-badge"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/25"
              >
                <span>🍱</span>
                <span>
                  {t.postCook.rolloverStagedLabel.replace(
                    "{name}",
                    `${dish.rolloverStaging.reservedCookedName} (${dish.rolloverStaging.reservedAmount})`,
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1 min-h-0">
          {step === 1 ? (
            /* Step 1: 3-Tap Closure */
            <div className="space-y-4 bg-secondary/35 p-4 rounded-2xl border border-border/60 animate-in fade-in duration-150">
              {/* 1. Taste Rating */}
              <div className="space-y-1.5 text-center">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  {t.postCook.tasteQuestion}
                </span>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={t.postCook.rateStarsAria.replace("{stars}", String(star))}
                      aria-pressed={star <= tasteRating}
                      onClick={() => setTasteRating(star)}
                      className="p-1 hover:scale-125 transition-transform cursor-pointer"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          star <= tasteRating
                            ? "text-amber-400 fill-amber-400"
                            : "text-muted-foreground/30"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Difficulty */}
              <div className="space-y-1.5 text-center">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  {t.postCook.effortMatchQuestion}
                </span>
                <div className="grid grid-cols-3 gap-2 pt-1 min-w-0">
                  {[
                    { id: "easy" as const, label: t.postCook.effortEasy },
                    { id: "just_right" as const, label: t.postCook.effortSpotOn },
                    { id: "hard" as const, label: t.postCook.effortHard },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDifficulty(opt.id)}
                      className={`py-2 px-1.5 sm:px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer leading-tight break-words min-w-0 flex items-center justify-center text-center ${
                        difficulty === opt.id
                          ? "bg-primary/15 border-primary text-primary shadow-sm"
                          : "bg-card border-border/60 text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Time Accuracy */}
              <div className="space-y-1.5 text-center">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                  {t.postCook.timeAccuracyQuestion.replace(
                    "{time}",
                    currentTierData.timeEstimate || "20m",
                  )}
                </span>
                <div className="grid grid-cols-3 gap-2 pt-1 min-w-0">
                  {[
                    { id: "faster" as const, label: t.postCook.timeFaster || "Faster" },
                    { id: "on_time" as const, label: t.postCook.timeOnTime || "On time" },
                    { id: "longer" as const, label: t.postCook.timeLonger || "Took longer" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimeAccuracy(opt.id)}
                      className={`py-2 px-1.5 sm:px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer leading-tight break-words min-w-0 flex items-center justify-center text-center ${
                        timeAccuracy === opt.id
                          ? "bg-primary/15 border-primary text-primary shadow-sm"
                          : "bg-card border-border/60 text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* Step 2: Pantry Depletion, Bookmark & Share */
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* 1-Tap Pantry Depletion Review with Remaining Quantities */}
              {currentTierData.ingredients && currentTierData.ingredients.length > 0 && (
                <div className="space-y-3 bg-muted/20 p-4 rounded-2xl border border-border/50">
                  <div className="border-b border-border/40 pb-2 mb-2">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5 uppercase tracking-wider">
                      🥫 {t.postCook.depletionHeading}
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {t.postCook.congratsSubtitle}
                    </p>
                  </div>
                  <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                    {currentTierData.ingredients.map((ing) => {
                      const pantryMatch = activePantry.find((p) =>
                        isIngredientMatch(p.name, ing.name),
                      );
                      const sub = subtractQuantities(pantryMatch?.amount, ing.amount);
                      const currentStatus = depletions[ing.name] || "recipe";

                      // Determine display remaining string
                      let remainingDisplay: {
                        text: string;
                        subtext?: string;
                        type: "success" | "depleted" | "neutral";
                      } = {
                        text: t.postCook.stillInPantry,
                        type: "neutral",
                      };

                      if (currentStatus === "all") {
                        remainingDisplay = { text: t.postCook.emptiedZeroLeft, type: "depleted" };
                      } else if (currentStatus === "unsure") {
                        remainingDisplay = {
                          text: pantryMatch?.amount
                            ? `${pantryMatch.amount} (${t.postCook.didntUse})`
                            : `${t.postCook.stillInPantry} (${t.postCook.didntUse})`,
                          type: "neutral",
                        };
                      } else if (
                        typeof currentStatus === "string" &&
                        !["recipe", "all", "half", "still_have", "unsure"].includes(currentStatus)
                      ) {
                        if (currentStatus.startsWith("used:")) {
                          const usedStr = currentStatus.replace(/^used:/, "").trim();
                          const customSub = subtractQuantities(pantryMatch?.amount, usedStr);
                          if (customSub.parsed) {
                            if (customSub.isDepleted) {
                              remainingDisplay = {
                                text: t.postCook.emptiedZeroLeft,
                                subtext: `${t.postCook.customUsageSubtext}: ${usedStr}`,
                                type: "depleted",
                              };
                            } else {
                              remainingDisplay = {
                                text: t.postCook.amountRemaining.replace(
                                  "{amount}",
                                  customSub.remainingAmountStr,
                                ),
                                subtext: `${t.postCook.customUsageSubtext}: ${usedStr}`,
                                type: "success",
                              };
                            }
                          } else {
                            remainingDisplay = {
                              text: `${usedStr}`,
                              subtext: t.postCook.customUsageSubtext,
                              type: "success",
                            };
                          }
                        } else {
                          remainingDisplay = {
                            text: t.postCook.amountRemaining.replace("{amount}", currentStatus),
                            type: "success",
                          };
                        }
                      } else if (currentStatus === "half") {
                        remainingDisplay = { text: t.postCook.halfRemaining, type: "success" };
                      } else {
                        // "recipe" or "still_have"
                        if (sub.parsed) {
                          if (sub.isDepleted) {
                            remainingDisplay = {
                              text: t.postCook.emptiedByRecipe,
                              type: "depleted",
                            };
                          } else {
                            remainingDisplay = {
                              text: t.postCook.amountRemaining.replace(
                                "{amount}",
                                sub.remainingAmountStr,
                              ),
                              subtext: t.postCook.autoDeductedSubtext,
                              type: "success",
                            };
                          }
                        } else if (pantryMatch?.amount) {
                          remainingDisplay = {
                            text: t.postCook.amountRemaining.replace(
                              "{amount}",
                              pantryMatch.amount,
                            ),
                            subtext: t.postCook.stillInPantry,
                            type: "success",
                          };
                        } else {
                          remainingDisplay = { text: t.postCook.stillInPantry, type: "success" };
                        }
                      }

                      const isCustomActive =
                        typeof currentStatus === "string" && currentStatus.startsWith("used:");

                      return (
                        <div
                          key={ing.name}
                          className={`p-3 rounded-xl border text-xs space-y-2.5 transition-all shadow-2xs ${
                            isCustomActive
                              ? "bg-primary/5 border-primary/40 ring-1 ring-primary/20"
                              : "bg-background border-border/70"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-bold text-foreground text-sm leading-tight block">
                                {ti(ing.name)}
                              </span>
                              {pantryMatch?.amount ? (
                                <span className="text-[10px] text-muted-foreground">
                                  {t.postCook.pantryHad.replace("{amount}", pantryMatch.amount)}
                                </span>
                              ) : (
                                <span className="text-[10px] text-muted-foreground">
                                  {t.postCook.pantryStockLabel}{" "}
                                  <span className="italic">{t.postCook.pantryStockAvailable}</span>
                                </span>
                              )}
                            </div>
                            {ing.amount && (
                              <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md shrink-0">
                                {t.postCook.recipeNeeded.replace("{amount}", ing.amount)}
                              </span>
                            )}
                          </div>

                          {/* Remainder status & Custom modal trigger */}
                          <div className="flex items-center justify-between gap-2 bg-muted/40 px-2.5 py-1.5 rounded-lg border border-border/40">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium min-w-0">
                              <span className="text-muted-foreground">
                                {t.postCook.pantryStockLabel}
                              </span>
                              <strong
                                className={`truncate ${
                                  remainingDisplay.type === "success"
                                    ? "text-emerald-700 dark:text-emerald-300 font-bold"
                                    : remainingDisplay.type === "depleted"
                                      ? "text-destructive font-semibold line-through"
                                      : "text-foreground font-semibold"
                                }`}
                              >
                                {remainingDisplay.text}
                              </strong>
                              {remainingDisplay.subtext && (
                                <span className="text-muted-foreground text-[10px]">
                                  ({remainingDisplay.subtext})
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const parsedPantry = parseQuantity(pantryMatch?.amount);
                                const parsedRecipe = parseQuantity(ing.amount);
                                const unit = parsedPantry?.unit || parsedRecipe?.unit || "g";
                                const pantryVal = parsedPantry?.value ?? 0;
                                let initialUsed =
                                  parsedRecipe?.value ??
                                  (pantryVal > 0 ? Math.min(300, pantryVal) : 250);

                                if (
                                  typeof currentStatus === "string" &&
                                  currentStatus.startsWith("used:")
                                ) {
                                  const existingUsedParsed = parseQuantity(
                                    currentStatus.replace("used:", ""),
                                  );
                                  if (existingUsedParsed) initialUsed = existingUsedParsed.value;
                                }

                                setCustomModalState({
                                  ingredientName: ing.name,
                                  pantryAmountStr:
                                    pantryMatch?.amount || t.postCook.pantryStockAvailable,
                                  recipeAmountStr: ing.amount || t.postCook.toTasteFallback,
                                  unit,
                                  usedValue: initialUsed,
                                  pantryValue: pantryVal,
                                });
                              }}
                              className={`text-[10px] font-semibold shrink-0 flex items-center gap-0.5 cursor-pointer py-0.5 px-2 rounded-md transition-all ${
                                isCustomActive
                                  ? "bg-primary text-primary-foreground font-bold shadow-xs"
                                  : "text-primary hover:bg-primary/10 border border-primary/20"
                              }`}
                            >
                              <span>✏️ {t.postCook.customBtn}</span>
                            </button>
                          </div>

                          {/* 3 Action Chips */}
                          <div className="grid grid-cols-3 gap-1.5 pt-0.5 w-full min-w-0">
                            {[
                              {
                                id: "recipe" as const,
                                label: t.postCook.asInRecipe,
                                title: t.postCook.asInRecipeTooltip,
                              },
                              {
                                id: "all" as const,
                                label: t.postCook.finishedPack,
                                title: t.postCook.finishedPackTooltip,
                              },
                              {
                                id: "unsure" as const,
                                label: t.postCook.didntUse,
                                title: t.postCook.didntUseTooltip,
                              },
                            ].map((opt) => {
                              const isSelected =
                                !isCustomActive &&
                                (opt.id === "recipe"
                                  ? currentStatus === "recipe" || currentStatus === "still_have"
                                  : currentStatus === opt.id);

                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setDepletions((prev) => ({ ...prev, [ing.name]: opt.id }));
                                  }}
                                  className={`w-full py-1.5 px-1 sm:px-2 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer text-center leading-tight break-words min-w-0 flex items-center justify-center ${
                                    isSelected
                                      ? "bg-primary text-primary-foreground border-primary shadow-xs font-bold"
                                      : "bg-secondary text-muted-foreground hover:text-foreground border-border/60 hover:bg-secondary/80"
                                  }`}
                                  title={opt.title}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Weeknight Staples Bookmark */}
              <button
                type="button"
                onClick={() => setIsSavedStaple(!isSavedStaple)}
                className={`w-full p-3.5 rounded-2xl border transition-all flex items-center justify-between text-left cursor-pointer ${
                  isSavedStaple
                    ? "bg-primary/10 border-primary text-foreground"
                    : "bg-card border-border text-muted-foreground hover:bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-3">
                  {isSavedStaple ? (
                    <BookmarkCheck className="w-5 h-5 text-primary shrink-0" />
                  ) : (
                    <Bookmark className="w-5 h-5 text-muted-foreground shrink-0" />
                  )}
                  <div>
                    <div className="text-sm font-semibold">
                      {isSavedStaple ? t.postCook.savedToStaples : t.postCook.addToStaples}
                    </div>
                    <div className="text-xs text-muted-foreground">{t.postCook.easyToRepeat}</div>
                  </div>
                </div>
                <span className="text-xs font-medium text-primary">
                  {isSavedStaple ? t.postCook.savedBadge : t.postCook.tapToSaveBadge}
                </span>
              </button>

              {/* Shareable Cook Card Snippet */}
              <div className="p-3 bg-muted/30 rounded-xl flex items-center justify-between text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-primary" />
                  <span>{t.postCook.shareWinWithFriends}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyCard();
                  }}
                  className="flex items-center gap-1 font-semibold text-primary hover:underline cursor-pointer"
                >
                  {copiedShareCard ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.postCook.copiedShortLabel}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t.postCook.copyCookCard}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Primary Action Bar */}
        <div className="p-4 sm:p-5 border-t border-border/50 bg-card/95 backdrop-blur-xs shrink-0">
          {step === 1 ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full py-3.5 sm:py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-base hover:bg-primary/90 transition-all shadow-md active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
            >
              <span>{t.postCook.nextUpdatePantry}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={isSubmitting}
                className="py-3.5 sm:py-4 px-4 rounded-2xl bg-secondary text-foreground hover:bg-secondary/80 font-semibold text-sm transition-all active:scale-[0.98] cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{t.common.back}</span>
              </button>
              <button
                type="button"
                onClick={handleComplete}
                disabled={isSubmitting}
                className={`flex-1 py-3.5 sm:py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-base hover:bg-primary/90 transition-all shadow-md active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 ${
                  isSubmitting ? "opacity-70 cursor-not-allowed" : ""
                }`}
              >
                <Check className="w-5 h-5" />
                <span>
                  {isSubmitting ? t.postCook.savingAndDeducting : t.postCook.finishAndReturnHome}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Custom Used Amount Bottom Drawer / Mini Modal */}
      {customModalState &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[9999] w-screen h-screen min-h-[100dvh] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-200"
            onClick={() => setCustomModalState(null)}
          >
            <div
              className="w-full sm:max-w-md bg-card border border-border rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-8 sm:zoom-in-95 duration-200 relative text-foreground"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Mobile drag handle */}
              <div className="w-12 h-1 bg-muted-foreground/30 rounded-full mx-auto -mt-1 mb-2 sm:hidden" />

              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-border/50 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Scale className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-foreground leading-tight">
                      {t.postCook.amountUsedModalTitle.replace(
                        "{name}",
                        ti(customModalState.ingredientName),
                      )}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {t.postCook.howMuchCookedPrompt}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomModalState(null)}
                  aria-label={t.common.cancel}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Context info: Pantry had & Recipe suggested */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                    {t.postCook.pantryStockLabel}
                  </span>
                  <span className="text-sm font-bold text-foreground">
                    {customModalState.pantryAmountStr}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-900 dark:text-amber-200">
                  <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-300 tracking-wider block">
                    {t.postCook.recipeNeeded.replace(": {amount}", "")}
                  </span>
                  <span className="text-sm font-bold">{customModalState.recipeAmountStr}</span>
                </div>
              </div>

              {/* Big Touch-Friendly Amount Selector */}
              <div className="p-4 rounded-2xl bg-secondary/50 border border-border/80 space-y-3">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block text-center">
                  {t.postCook.amountUsedInCook}
                </label>

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const step =
                        customModalState.unit === "pcs" || customModalState.unit === "cloves"
                          ? 1
                          : 50;
                      setCustomModalState((prev) =>
                        prev ? { ...prev, usedValue: Math.max(0, prev.usedValue - step) } : null,
                      );
                    }}
                    className="w-12 h-12 rounded-2xl bg-card border border-border flex items-center justify-center text-foreground font-black text-xl hover:bg-muted active:scale-90 transition-all shadow-xs cursor-pointer"
                  >
                    <Minus className="h-5 w-5" />
                  </button>

                  <div className="flex items-center gap-1 bg-background px-4 py-2 rounded-2xl border-2 border-primary shadow-inner min-w-[140px] justify-center">
                    <input
                      type="number"
                      min="0"
                      value={customModalState.usedValue}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setCustomModalState((prev) =>
                          prev ? { ...prev, usedValue: isNaN(val) ? 0 : val } : null,
                        );
                      }}
                      className="text-2xl font-black text-foreground text-center bg-transparent w-24 focus:outline-none"
                      autoFocus
                    />
                    <span className="text-base font-bold text-muted-foreground">
                      {customModalState.unit}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const step =
                        customModalState.unit === "pcs" || customModalState.unit === "cloves"
                          ? 1
                          : 50;
                      setCustomModalState((prev) =>
                        prev ? { ...prev, usedValue: prev.usedValue + step } : null,
                      );
                    }}
                    className="w-12 h-12 rounded-2xl bg-card border border-border flex items-center justify-center text-foreground font-black text-xl hover:bg-muted active:scale-90 transition-all shadow-xs cursor-pointer"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>

                {/* Incremental steppers */}
                <div className="flex items-center justify-center gap-1.5 pt-1">
                  {(customModalState.unit === "pcs" || customModalState.unit === "cloves"
                    ? [-1, 1]
                    : [-50, -10, 10, 50]
                  ).map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        setCustomModalState((prev) =>
                          prev ? { ...prev, usedValue: Math.max(0, prev.usedValue + delta) } : null,
                        );
                      }}
                      className="px-2.5 py-1 rounded-lg bg-card border border-border text-[11px] font-bold text-muted-foreground hover:text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer"
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  {t.postCook.quickShortcuts}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseQuantity(customModalState.recipeAmountStr);
                      if (parsed) {
                        setCustomModalState((prev) =>
                          prev ? { ...prev, usedValue: parsed.value } : null,
                        );
                      }
                    }}
                    className="p-2 rounded-xl bg-muted/60 border border-border/80 text-[11px] font-semibold text-center hover:bg-muted transition-all cursor-pointer leading-tight"
                  >
                    {t.postCook.asInRecipe} ({customModalState.recipeAmountStr})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (customModalState.pantryValue > 0) {
                        const half = Math.round((customModalState.pantryValue / 2) * 10) / 10;
                        setCustomModalState((prev) => (prev ? { ...prev, usedValue: half } : null));
                      }
                    }}
                    className="p-2 rounded-xl bg-muted/60 border border-border/80 text-[11px] font-semibold text-center hover:bg-muted transition-all cursor-pointer leading-tight"
                  >
                    {t.postCook.halfRemaining}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (customModalState.pantryValue > 0) {
                        setCustomModalState((prev) =>
                          prev ? { ...prev, usedValue: customModalState.pantryValue } : null,
                        );
                      }
                    }}
                    className="p-2 rounded-xl bg-muted/60 border border-border/80 text-[11px] font-semibold text-center hover:bg-muted transition-all cursor-pointer leading-tight"
                  >
                    {t.postCook.emptiedZeroLeft}
                  </button>
                </div>
              </div>

              {/* Live Preview Card */}
              {(() => {
                const remainingVal =
                  customModalState.pantryValue > 0
                    ? Math.max(0, customModalState.pantryValue - customModalState.usedValue)
                    : null;
                const isDepleted = remainingVal !== null && remainingVal <= 0.05;

                return (
                  <div
                    className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                      isDepleted
                        ? "bg-destructive/10 border-destructive/30 text-destructive"
                        : "bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base">{isDepleted ? "⚠️" : "✨"}</span>
                      <div className="leading-snug">
                        <span className="font-bold block">
                          {isDepleted
                            ? t.postCook.emptiedZeroLeft
                            : t.postCook.amountRemaining.replace(
                                "{amount}",
                                remainingVal !== null
                                  ? `${remainingVal}${customModalState.unit}`
                                  : t.postCook.pantryStockAvailable,
                              )}
                        </span>
                        <span className="text-[10px] opacity-80">
                          {isDepleted ? t.postCook.emptiedZeroLeft : t.postCook.autoDeductedSubtext}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Actions */}
              <div className="flex items-center gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setCustomModalState(null)}
                  className="flex-1 py-3 rounded-2xl border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground text-xs font-bold transition-all cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const formatted = `${customModalState.usedValue}${customModalState.unit}`;
                    setDepletions((prev) => ({
                      ...prev,
                      [customModalState.ingredientName]: `used:${formatted}`,
                    }));
                    setCustomModalState(null);
                    toast.success(`${ti(customModalState.ingredientName)}: ${formatted}`);
                  }}
                  className="flex-2 py-3 rounded-2xl bg-primary text-primary-foreground text-xs font-bold shadow-md hover:bg-primary/90 active:scale-98 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  {t.common.save || "Save"} ({customModalState.usedValue}
                  {customModalState.unit})
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
