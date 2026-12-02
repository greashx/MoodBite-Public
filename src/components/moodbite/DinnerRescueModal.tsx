import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  X,
  Zap,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  ArrowLeft,
  Mic,
  MicOff,
  Flame,
  RefreshCw,
  Utensils,
  Plus,
  Check,
  RotateCcw,
  ChefHat,
  Volume2,
  Timer,
} from "lucide-react";
import type { DishConcept, PantryItem, TierId } from "@/lib/moodbite/types";
import { useTranslation, getSpeechLocale, localizeDishConcept } from "@/lib/i18n";
import {
  type RescueScenarioId,
  RESCUE_SCENARIOS,
  generateDinnerRescue,
  applyRescueSubstitution,
  type DinnerRescueResult,
} from "@/lib/moodbite/dinnerRescueEngine";
import { parseVoiceTranscriptLocally } from "@/services/pantryIntakeService";
import { requestMicrophonePermission } from "@/lib/moodbite/microphonePermissions";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";

export interface DinnerRescueModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialScenario?: RescueScenarioId;
  onSelectRescueDish?: (dish: DishConcept, tierId: TierId, initialHandsFree?: boolean) => void;
  onStartCooking?: (dish: DishConcept, tierId: TierId) => void;
  pantryItems?: PantryItem[];
  equipment?: string[];
}

// Curated pill lists tailored to each scenario matching dispatch specs
const SCENARIO_PILL_SETS: Record<
  RescueScenarioId,
  {
    primaryPills: string[];
    secondaryPills: string[];
  }
> = {
  scenario_a: {
    primaryPills: ["Chicken Breast", "Ground Beef", "Pork Chops", "Tofu", "Eggs", "Salmon Fillet"],
    secondaryPills: ["Broccoli", "Bell Pepper", "Carrots", "Zucchini", "Spinach", "Onion"],
  },
  scenario_b: {
    primaryPills: [
      "Cooked Rice",
      "Cooked Pasta",
      "Roast Chicken",
      "Boiled Potatoes",
      "Cooked Meat",
      "Roasted Veg",
    ],
    secondaryPills: ["Fresh Eggs", "Spinach", "Fresh Herbs", "Lemon", "Tomatoes", "Green Onion"],
  },
  scenario_c: {
    primaryPills: [
      "Canned Chickpeas",
      "Canned Tomatoes",
      "Pasta",
      "Black Beans",
      "Eggs",
      "Cheese",
      "Bread",
      "Rice",
      "Butter",
    ],
    secondaryPills: [
      "Olive Oil",
      "Garlic",
      "Soy Sauce",
      "Mustard",
      "Hot Sauce",
      "Vinegar",
      "Mayonnaise",
      "Ketchup",
    ],
  },
};

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: {
    [index: number]: SpeechRecognitionResultItem;
  };
}

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((error: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export function DinnerRescueModal({
  open,
  onOpenChange,
  initialScenario = "scenario_a",
  onSelectRescueDish,
  onStartCooking,
  pantryItems = [],
  equipment = ["1 Skillet"],
}: DinnerRescueModalProps) {
  const { t, ti, te, lang } = useTranslation();
  const [activeScenario, setActiveScenario] = useState<RescueScenarioId>(initialScenario);
  const [selectedPills, setSelectedPills] = useState<string[]>([]);
  const [customTextInput, setCustomTextInput] = useState("");
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [rescueAppliance, setRescueAppliance] = useState<"1 Skillet" | "Air Fryer" | "Sheet Pan">(
    () => {
      const eqLower = (equipment || []).map((e) => e.toLowerCase());
      if (eqLower.length === 1 && eqLower[0]?.includes("air fryer")) return "Air Fryer";
      if (
        eqLower.length === 1 &&
        (eqLower[0]?.includes("sheet pan") || eqLower[0]?.includes("oven"))
      )
        return "Sheet Pan";
      return "1 Skillet";
    },
  );

  // Modal navigation step: "intake" | "recommendation"
  const [viewStep, setViewStep] = useState<"intake" | "recommendation">("intake");
  const [rescueResult, setRescueResult] = useState<DinnerRescueResult | null>(null);

  // Timer simulation for the 60-second budget indication
  const [secondsElapsed, setSecondsElapsed] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const stopVoiceListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  // Sync initialScenario when modal opens or initialScenario prop changes
  useEffect(() => {
    if (open) {
      setActiveScenario(initialScenario);
      setViewStep("intake");
      setSecondsElapsed(0);
    } else {
      stopVoiceListening();
    }
  }, [open, initialScenario, stopVoiceListening]);

  // Body scroll-lock and Escape key dismissal when modal is open
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const prevOverflow = typeof document !== "undefined" ? document.body.style.overflow : "";
    if (typeof document !== "undefined") {
      document.body.style.overflow = "hidden";
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stopVoiceListening();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (typeof document !== "undefined") {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [open, onOpenChange, stopVoiceListening]);

  // Elapsed timer ticker for 60s intake budget cue
  useEffect(() => {
    if (!open) return;
    const interval = setInterval(() => {
      setSecondsElapsed((prev) => Math.min(60, prev + 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [open]);

  // Clean up speech recognition on unmount
  useEffect(() => {
    return () => {
      stopVoiceListening();
    };
  }, [stopVoiceListening]);

  const handleToggleVoice = async () => {
    triggerLightHaptic();
    if (isListening) {
      stopVoiceListening();
      return;
    }

    if (typeof window === "undefined") return;

    const SpeechRecognition =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionInstance;
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceError(
        t.voice.notSupported ||
          "Voice recognition not supported in this browser. Please type ingredients below.",
      );
      return;
    }

    const hasPermission = await requestMicrophonePermission();
    if (!hasPermission) {
      setVoiceError(
        t.voice.micPermissionDenied ||
          "Microphone access denied. Please allow microphone permission or type below.",
      );
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = getSpeechLocale(lang);

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceError(null);
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let fullTranscript = "";
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i]?.[0];
          if (item?.transcript) {
            fullTranscript += item.transcript + " ";
          }
        }
        const clean = fullTranscript.trim();
        setVoiceTranscript(clean);

        // Instant local transcript parsing: extract ingredients without blocking
        const parsed = parseVoiceTranscriptLocally(clean);
        if (parsed.length > 0) {
          setSelectedPills((prev) => {
            const next = [...prev];
            parsed.forEach((item) => {
              if (item.name && !next.some((p) => p.toLowerCase() === item.name.toLowerCase())) {
                next.push(item.name);
              }
            });
            return next;
          });
        }
      };

      recognition.onerror = (err: { error: string }) => {
        console.warn("Speech recognition error:", err);
        setIsListening(false);
        if (err.error !== "no-speech") {
          setVoiceError(t.rescue.voiceInputPausedError);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      console.warn("Speech recognition start failed:", e);
      setIsListening(false);
      setVoiceError(t.rescue.speechStartFailedError);
    }
  };

  const handleTogglePill = (pillName: string) => {
    triggerLightHaptic();
    setSelectedPills((prev) => {
      const exists = prev.some((p) => p.toLowerCase() === pillName.toLowerCase());
      if (exists) {
        return prev.filter((p) => p.toLowerCase() !== pillName.toLowerCase());
      } else {
        return [...prev, pillName];
      }
    });
  };

  const handleAddCustomText = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = customTextInput.trim();
    if (!text) return;

    triggerLightHaptic();
    const parsed = parseVoiceTranscriptLocally(text);
    if (parsed.length > 0) {
      setSelectedPills((prev) => {
        const next = [...prev];
        parsed.forEach((item) => {
          if (item.name && !next.some((p) => p.toLowerCase() === item.name.toLowerCase())) {
            next.push(item.name);
          }
        });
        return next;
      });
    } else {
      setSelectedPills((prev) => {
        if (!prev.some((p) => p.toLowerCase() === text.toLowerCase())) {
          return [...prev, text];
        }
        return prev;
      });
    }
    setCustomTextInput("");
  };

  const handleGenerateRescue = () => {
    triggerMediumHaptic();
    stopVoiceListening();

    let effectivePills = selectedPills;
    if (effectivePills.length === 0 && !customTextInput.trim() && !voiceTranscript.trim()) {
      effectivePills = [
        currentPillSet.primaryPills[0] || "Eggs",
        currentPillSet.secondaryPills[0] || "Garlic",
      ];
      setSelectedPills(effectivePills);
    }

    const result = generateDinnerRescue({
      scenario: activeScenario,
      selectedPills: effectivePills,
      customText: customTextInput.trim() || undefined,
      voiceTranscript: voiceTranscript.trim() || undefined,
      pantryItems,
      equipment: [rescueAppliance],
    });

    setRescueResult({
      ...result,
      recipe: localizeDishConcept(result.recipe, lang),
    });
    setViewStep("recommendation");
  };

  const handleApplySubstitute = (oldName: string, newName: string) => {
    if (!rescueResult) return;
    triggerMediumHaptic();

    const updated = applyRescueSubstitution(rescueResult.recipe, oldName, newName, pantryItems);
    setRescueResult({
      ...updated,
      recipe: localizeDishConcept(updated.recipe, lang),
    });
  };

  const handleUnblockWithBase = (baseName: string) => {
    triggerLightHaptic();
    const newPills = [...selectedPills, baseName];
    setSelectedPills(newPills);

    const updated = generateDinnerRescue({
      scenario: activeScenario,
      selectedPills: newPills,
      pantryItems,
      equipment: [rescueAppliance],
    });
    setRescueResult({
      ...updated,
      recipe: localizeDishConcept(updated.recipe, lang),
    });
  };

  const handleStartCooking = () => {
    if (!rescueResult) return;
    triggerMediumHaptic();

    const tierToStart = rescueResult.recommendedTierId || "lazy";

    if (onStartCooking) {
      onStartCooking(rescueResult.recipe, tierToStart);
    } else if (onSelectRescueDish) {
      onSelectRescueDish(rescueResult.recipe, tierToStart, true);
    }

    onOpenChange(false);
  };

  if (!open) return null;

  const currentScenarioConfig = RESCUE_SCENARIOS[activeScenario];
  const currentPillSet = SCENARIO_PILL_SETS[activeScenario];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rescue-modal-title"
    >
      <div className="w-full max-w-xl rounded-t-3xl sm:rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-2xl animate-in slide-in-from-bottom-5 duration-200 flex flex-col max-h-[92dvh] overflow-hidden">
        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/50 shrink-0 flex-wrap sm:flex-nowrap min-w-0">
          <div className="flex items-center gap-2 xs:gap-2.5 min-w-0 shrink">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold shrink-0">
              <Zap className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 xs:gap-2 flex-wrap min-w-0">
                <h2
                  id="rescue-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-foreground truncate"
                >
                  {t.rescue.title}
                </h2>
                <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary shrink-0 whitespace-nowrap">
                  {/* Scenario A / Scenario B / Scenario C */}
                  {activeScenario === "scenario_a"
                    ? t.rescue.scenarioABadge
                    : activeScenario === "scenario_b"
                      ? t.rescue.scenarioBBadge
                      : t.rescue.scenarioCBadge}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">{t.rescue.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 xs:gap-2 shrink-0 ml-auto">
            {/* 60s Intake Budget Counter */}
            <div
              className={`flex items-center gap-1 text-[10px] xs:text-[11px] font-medium px-2 xs:px-2.5 py-1 rounded-full shrink-0 whitespace-nowrap ${
                secondsElapsed >= 60
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                  : "bg-muted/80 text-muted-foreground"
              }`}
            >
              <Clock className="h-3 w-3 text-primary shrink-0" />
              <span>
                {secondsElapsed >= 60
                  ? t.rescue.intakeTimeUp
                  : t.rescue.intakeTimeLeft
                      .replace("{seconds}", String(60 - secondsElapsed))
                      .replace("{s}", String(60 - secondsElapsed))}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label={t.common.close}
              className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scenario Switcher Tabs */}
        <div className="grid grid-cols-3 gap-1.5 pt-3 pb-2 shrink-0">
          {(
            [
              {
                id: "scenario_a",
                icon: <Flame className="h-3.5 w-3.5 shrink-0" />,
                label: t.rescue.freshPairTab || "Fresh Pair",
              },
              {
                id: "scenario_b",
                icon: <RefreshCw className="h-3.5 w-3.5 shrink-0" />,
                label: t.rescue.leftoversTab || "Leftovers",
              },
              {
                id: "scenario_c",
                icon: <Utensils className="h-3.5 w-3.5 shrink-0" />,
                label: t.rescue.pantryOddsTab || "Pantry Odds",
              },
            ] as const
          ).map((tab) => {
            const isCurrent = activeScenario === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerLightHaptic();
                  setActiveScenario(tab.id);
                  if (viewStep === "recommendation") {
                    setViewStep("intake");
                  }
                }}
                className={`flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-1.5 sm:px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer min-w-0 ${
                  isCurrent
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {secondsElapsed >= 60 && viewStep === "intake" && (
          <button
            type="button"
            onClick={handleGenerateRescue}
            className="mx-1 mb-1 p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 text-center animate-in fade-in flex items-center justify-center gap-1.5 hover:bg-amber-500/20 transition-colors cursor-pointer"
          >
            <Timer className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{t.rescue.emergencyPickBanner}</span>
          </button>
        )}

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar py-2 space-y-4">
          {viewStep === "intake" ? (
            /* ========================================================================= */
            /* STEP 1: RAPID INTAKE (<3 CLICKS)                                          */
            /* ========================================================================= */
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Scenario Explanation */}
              <div className="rounded-2xl bg-muted/40 p-3 border border-border/40 text-xs">
                <p className="font-semibold text-foreground">
                  {activeScenario === "scenario_a"
                    ? t.rescue.scenarioATitle
                    : activeScenario === "scenario_b"
                      ? t.rescue.scenarioBTitle
                      : t.rescue.scenarioCTitle}
                </p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  {activeScenario === "scenario_a"
                    ? t.rescue.scenarioATagline
                    : activeScenario === "scenario_b"
                      ? t.rescue.scenarioBTagline
                      : t.rescue.scenarioCTagline}
                </p>
              </div>

              {/* Appliance Mode Selector (Skillet / Air Fryer / Sheet Pan) */}
              <div>
                <label className="text-xs font-bold text-foreground mb-1.5 block">
                  {t.rescue.cookingVessel}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["1 Skillet", "Air Fryer", "Sheet Pan"] as const).map((app) => {
                    const isSelected = rescueAppliance === app;
                    return (
                      <button
                        key={app}
                        type="button"
                        onClick={() => {
                          triggerLightHaptic();
                          setRescueAppliance(app);
                        }}
                        className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? "bg-primary/15 text-primary border border-primary/40 shadow-xs"
                            : "bg-secondary/60 text-muted-foreground hover:text-foreground border border-border/50"
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{te(app)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Curated Quick-Tap Pills */}
              <div>
                <label className="text-xs font-bold text-foreground mb-1.5 block">
                  {activeScenario === "scenario_a"
                    ? t.rescue.pickProtein
                    : activeScenario === "scenario_b"
                      ? t.rescue.pickLeftover
                      : t.rescue.pickOdds}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {currentPillSet.primaryPills.map((pill) => {
                    const isSelected = selectedPills.some(
                      (p) => p.toLowerCase() === pill.toLowerCase(),
                    );
                    return (
                      <button
                        key={pill}
                        type="button"
                        onClick={() => handleTogglePill(pill)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-semibold shadow-xs ring-1 ring-primary"
                            : "bg-secondary/80 text-foreground hover:bg-secondary border border-border/60"
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                        <span>{ti(pill)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Secondary Curated Quick-Tap Pills */}
              <div>
                <label className="text-xs font-bold text-foreground mb-1.5 block">
                  {activeScenario === "scenario_a"
                    ? t.rescue.pickVeg
                    : activeScenario === "scenario_b"
                      ? t.rescue.pickFresh
                      : t.rescue.pickCondiments}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {currentPillSet.secondaryPills.map((pill) => {
                    const isSelected = selectedPills.some(
                      (p) => p.toLowerCase() === pill.toLowerCase(),
                    );
                    return (
                      <button
                        key={pill}
                        type="button"
                        onClick={() => handleTogglePill(pill)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                          isSelected
                            ? "bg-primary text-primary-foreground font-semibold shadow-xs ring-1 ring-primary"
                            : "bg-secondary/80 text-foreground hover:bg-secondary border border-border/60"
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                        <span>{ti(pill)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Voice Dump & Custom Text Input */}
              <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    <span>{t.rescue.quickVoiceDumpOrType}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                      isListening
                        ? "bg-red-500 text-white animate-pulse"
                        : "bg-primary/10 text-primary hover:bg-primary/20"
                    }`}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>{t.voice.listening || "Listening..."}</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        <span>{t.rescue.speakFridge || "Speak Fridge"}</span>
                      </>
                    )}
                  </button>
                </div>

                {voiceError && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">{voiceError}</p>
                )}

                {voiceTranscript && (
                  <div className="rounded-xl bg-background/80 p-2 text-xs text-muted-foreground border border-border/40">
                    <span className="font-semibold text-foreground">
                      {t.rescue.heardLabel || "Heard:"}{" "}
                    </span>
                    &ldquo;{voiceTranscript}&rdquo;
                  </div>
                )}

                {/* Fallback Text Input */}
                <form onSubmit={handleAddCustomText} className="flex gap-2">
                  <input
                    type="text"
                    value={customTextInput}
                    onChange={(e) => setCustomTextInput(e.target.value)}
                    placeholder={
                      t.rescue.textInputPlaceholder || "e.g. some chicken, handful of spinach..."
                    }
                    className="flex-1 rounded-xl border border-border/70 bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <button
                    type="submit"
                    disabled={!customTextInput.trim()}
                    className="rounded-xl bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-40 transition-colors"
                  >
                    {t.common.add || "Add"}
                  </button>
                </form>

                <p className="text-[10px] text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-primary shrink-0" />
                  <span>{t.rescue.uncertaintyFriendly}</span>
                </p>
              </div>

              {/* Selected Pills Chips */}
              {selectedPills.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground mb-1.5">
                    <span>
                      {t.rescue.selectedIngredientsCount.replace(
                        "{count}",
                        String(selectedPills.length),
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedPills([])}
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      {t.common.clearAll}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {selectedPills.map((pill) => (
                      <span
                        key={pill}
                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary border border-primary/20 px-2.5 py-0.5 text-xs font-medium"
                      >
                        <span>{pill}</span>
                        <button
                          type="button"
                          onClick={() => handleTogglePill(pill)}
                          aria-label={`Remove ${pill}`}
                          className="hover:text-foreground"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* ========================================================================= */
            /* STEP 2: BEST-FIT RECOMMENDATION & PREFLIGHT TRUST CONTRACT               */
            /* ========================================================================= */
            rescueResult && (
              <div className="space-y-4 animate-in fade-in duration-200">
                {/* Back to Intake Button */}
                <button
                  type="button"
                  onClick={() => setViewStep("intake")}
                  className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{t.rescue.adjustIngredients}</span>
                </button>

                {/* Recipe Hero Presentation */}
                <div className="rounded-2xl border border-border/80 bg-gradient-to-br from-card to-primary/5 p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="rounded-md bg-primary/15 text-primary text-[10px] font-bold px-2 py-0.5">
                        {t.rescue.bestFitRescue}
                      </span>
                      <h3 className="font-display text-base sm:text-lg font-bold text-foreground mt-1">
                        {rescueResult.recipe.title}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {rescueResult.recipe.subtitle}
                      </p>
                    </div>

                    <div className="flex flex-col items-end shrink-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-foreground">
                        <Clock className="h-3 w-3 text-primary" />
                        <span>
                          {rescueResult.timeMinutes} {t.common.minutes || "min"}
                        </span>
                      </span>
                      <span className="text-[10px] text-muted-foreground mt-1">
                        {rescueResult.recommendedTierId === "lazy"
                          ? t.rescue.onePanFast
                          : t.rescue.stagedTwentyMin}
                      </span>
                    </div>
                  </div>

                  {/* Sensory Cue */}
                  {rescueResult.recipe.tiers[
                    rescueResult.recommendedTierId
                  ]?.steps?.[1]?.sensoryCue?.cueText?.trim() && (
                    <div className="mt-3 rounded-xl bg-background/80 p-2.5 text-xs border border-border/40 text-muted-foreground flex items-start gap-2">
                      <Sparkles className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-foreground">{t.rescue.sensoryGuide} </strong>
                        {rescueResult.recipe.tiers[
                          rescueResult.recommendedTierId
                        ]?.steps?.[1]?.sensoryCue?.cueText.trim()}
                      </span>
                    </div>
                  )}
                </div>

                {/* Preflight Trust Contract Card */}
                <div
                  className={`rounded-2xl border p-4 transition-all ${
                    rescueResult.preflightGate.gate === "READY"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200"
                      : rescueResult.preflightGate.gate === "CONDITIONAL"
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-950 dark:text-amber-200"
                        : "border-red-500/30 bg-red-500/10 text-red-950 dark:text-red-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-xl font-bold shrink-0 mt-0.5 ${
                          rescueResult.preflightGate.gate === "READY"
                            ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                            : rescueResult.preflightGate.gate === "CONDITIONAL"
                              ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                              : "bg-red-500/20 text-red-600 dark:text-red-300"
                        }`}
                      >
                        {rescueResult.preflightGate.gate === "READY" ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : rescueResult.preflightGate.gate === "CONDITIONAL" ? (
                          <AlertTriangle className="h-4 w-4" />
                        ) : (
                          <ShieldAlert className="h-4 w-4" />
                        )}
                      </span>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs uppercase tracking-wider">
                            {t.rescue.preflightTrustContract}
                          </span>
                          <span className="font-bold text-xs">
                            {rescueResult.preflightGate.gate === "READY"
                              ? t.rescue.readyBadge
                              : rescueResult.preflightGate.gate === "CONDITIONAL"
                                ? t.rescue.conditionalBadge
                                : t.rescue.blockedBadge}
                          </span>
                        </div>
                        <p className="text-xs font-semibold mt-0.5">
                          {rescueResult.preflightGate.gate === "READY"
                            ? lang === "ru"
                              ? "Все ингредиенты подтверждены"
                              : lang === "de"
                                ? "Alle Zutaten bestätigt"
                                : rescueResult.preflightGate.headline
                            : rescueResult.preflightGate.headline}
                        </p>
                        <p className="text-xs opacity-90 mt-0.5 leading-relaxed">
                          {rescueResult.preflightGate.gate === "READY"
                            ? lang === "ru"
                              ? "Все необходимые белки и базовые ингредиенты проверены. Можно разогревать сковороду!"
                              : lang === "de"
                                ? "Alle benötigten Proteine und Grundzutaten sind vorrätig. Die Pfanne kann erhitzt werden!"
                                : rescueResult.preflightGate.detail
                            : rescueResult.preflightGate.detail}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 1-Tap In-Pantry Substitute Actions for CONDITIONAL gate */}
                  {rescueResult.preflightGate.gate === "CONDITIONAL" &&
                    rescueResult.preflightGate.missingItemsWithPantrySubs.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-amber-500/20 space-y-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider">
                          {t.rescue.verifiedSubstitutions}
                        </p>
                        {rescueResult.preflightGate.missingItemsWithPantrySubs.map((sub, idx) => (
                          <div
                            key={idx}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background/80 p-2.5 border border-amber-500/30 text-xs text-foreground"
                          >
                            <div>
                              <span className="text-muted-foreground line-through mr-1">
                                {sub.missingName}
                              </span>
                              <span className="font-semibold text-foreground">
                                → {sub.substitute.name}
                              </span>
                              {sub.substitute.rationale && (
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                  {sub.substitute.rationale}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                handleApplySubstitute(sub.missingName, sub.substitute.name)
                              }
                              className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700 transition-colors cursor-pointer"
                            >
                              {t.rescue.swapWith.replace("{name}", sub.substitute.name)}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                  {/* 1-Tap Unblock Shortcuts for BLOCKED gate */}
                  {rescueResult.preflightGate.gate === "BLOCKED" && (
                    <div className="mt-3 pt-3 border-t border-red-500/20 space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider">
                        {t.rescue.unblockMealBase}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {["Eggs", "Bread", "Canned Beans", "Rice", "Pasta"].map((base) => (
                          <button
                            key={base}
                            type="button"
                            onClick={() => handleUnblockWithBase(base)}
                            className="rounded-lg bg-red-600/10 text-red-700 dark:text-red-300 border border-red-500/30 px-2.5 py-1 text-xs font-semibold hover:bg-red-600/20 transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <Plus className="h-3 w-3" />
                            <span>
                              {t.common.add || "Add"} {ti(base)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Scenario B Food Safety Warm-Through Alert */}
                {activeScenario === "scenario_b" && (
                  <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3 text-xs text-foreground flex items-start gap-2">
                    <Sparkles className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-semibold">{t.rescue.usdaReheatSafety} </strong>
                      {t.rescue.usdaReheatDetail}
                    </div>
                  </div>
                )}

                {/* Ingredients Checklist */}
                <div>
                  <h4 className="text-xs font-bold text-foreground mb-2">
                    {t.rescue.dishIngredients.replace(
                      "{count}",
                      String(
                        rescueResult.recipe.tiers[rescueResult.recommendedTierId]?.ingredients
                          ?.length || 0,
                      ),
                    )}
                  </h4>
                  <div className="grid grid-cols-2 gap-1.5">
                    {rescueResult.recipe.tiers[rescueResult.recommendedTierId]?.ingredients?.map(
                      (item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded-xl bg-muted/40 px-2.5 py-1.5 text-xs border border-border/40"
                        >
                          <span className="font-medium text-foreground truncate pr-1">
                            {ti(item.name)}
                          </span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {item.amount || t.common.toTaste}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        {/* Modal Sticky Bottom Action Footer */}
        <div className="pt-3 pb-[max(0.25rem,env(safe-area-inset-bottom))] border-t border-border/50 shrink-0">
          {viewStep === "intake" ? (
            <button
              type="button"
              onClick={handleGenerateRescue}
              disabled={
                secondsElapsed < 60 &&
                selectedPills.length === 0 &&
                !customTextInput.trim() &&
                !voiceTranscript.trim()
              }
              className="w-full rounded-2xl bg-primary py-3 px-4 text-xs sm:text-sm font-bold text-primary-foreground shadow-md transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
            >
              <Zap className="h-4 w-4 fill-current" />
              <span>
                {secondsElapsed >= 60 &&
                selectedPills.length === 0 &&
                !customTextInput.trim() &&
                !voiceTranscript.trim()
                  ? t.rescue.chefEmergencyPickBtn
                  : `${t.rescue.rescueMyDinnerBtn}${selectedPills.length > 0 ? ` • ${selectedPills.length} ${selectedPills.length === 1 ? t.common.item : t.common.items}` : ""}`}
              </span>
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleStartCooking}
                disabled={rescueResult?.preflightGate.gate === "BLOCKED"}
                className="flex-1 rounded-2xl bg-primary py-3 px-4 text-xs sm:text-sm font-bold text-primary-foreground shadow-md transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
              >
                <ChefHat className="h-4 w-4" />
                <span>
                  {rescueResult?.preflightGate.gate === "BLOCKED"
                    ? t.rescue.addBaseToUnblock
                    : t.rescue.startCookingNowBtn
                        .replace("{mins}", String(rescueResult?.timeMinutes || 20))
                        .replace("{time}", String(rescueResult?.timeMinutes || 20))}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
