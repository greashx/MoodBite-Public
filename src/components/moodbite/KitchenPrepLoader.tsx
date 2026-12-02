import { useEffect, useState } from "react";
import { ChefHat, Check, Flame, Sparkles, Utensils, Clock } from "lucide-react";
import type { PantryItem } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";

interface KitchenPrepLoaderProps {
  pantry: PantryItem[];
  equipment: string[];
  servings: number;
  vibeText?: string;
  isExiting?: boolean;
}

interface StepItem {
  id: number;
  title: string;
  detail: string;
  icon: typeof ChefHat;
}

export function KitchenPrepLoader({
  pantry,
  equipment,
  servings,
  vibeText,
  isExiting = false,
}: KitchenPrepLoaderProps) {
  const { t, ti, te } = useTranslation();
  const [activeStep, setActiveStep] = useState(0);
  const [progress, setProgress] = useState(15);

  const previewNames = pantry
    .slice(0, 3)
    .map((p) => ti(p.name))
    .join(", ");
  const preview = `${previewNames}${pantry.length > 3 ? "..." : ""}`;
  const localizedEquipment =
    equipment.length > 0 ? equipment.map((eq) => te(eq)).join(", ") : te("Stovetop");
  const portionUnit = servings === 1 ? t.wizard.portionOne : t.wizard.portionMany;

  const steps: StepItem[] = [
    {
      id: 0,
      title: t.wizard.loaderStep1Title,
      detail: t.wizard.loaderStep1Detail
        .replace("{count}", String(pantry.length))
        .replace("{preview}", preview),
      icon: Utensils,
    },
    {
      id: 1,
      title: t.wizard.loaderStep2Title,
      detail: t.wizard.loaderStep2Detail
        .replace("{equipment}", localizedEquipment)
        .replace("{servings}", String(servings))
        .replace("{unit}", portionUnit),
      icon: Flame,
    },
    {
      id: 2,
      title: t.wizard.loaderStep3Title,
      detail: t.wizard.loaderStep3Detail.replace("{vibe}", vibeText || t.wizard.loaderVibeFallback),
      icon: Sparkles,
    },
  ];

  useEffect(() => {
    const t1 = setTimeout(() => {
      setActiveStep(1);
      setProgress(55);
    }, 450);

    const t2 = setTimeout(() => {
      setActiveStep(2);
      setProgress(90);
    }, 950);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <div
      data-testid="kitchen-prep-loader"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-background/88 backdrop-blur-md px-6 transition-opacity duration-300 ease-out motion-reduce:transition-none ${
        isExiting ? "opacity-0 pointer-events-none" : "opacity-100 animate-in fade-in duration-200"
      }`}
    >
      <div className="editorial-card w-full max-w-sm rounded-3xl p-6 shadow-2xl text-center relative overflow-hidden">
        {/* Subtle Editorial Warm Glow */}
        <div className="absolute -top-16 -left-16 w-36 h-36 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-36 h-36 bg-amber-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Animated Icon Header */}
        <div className="mx-auto mb-4 relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/12 text-primary border border-primary/25 shadow-2xs">
          <ChefHat size={30} className="editorial-float" />
          <span className="absolute -top-1 -right-1 flex h-4 w-4">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
            <span className="relative inline-flex rounded-full h-4 w-4 bg-primary text-[9px] font-bold text-primary-foreground items-center justify-center">
              ✦
            </span>
          </span>
        </div>

        <span className="editorial-kicker text-primary block mb-1">{t.wizard.loaderKicker}</span>
        <h3 className="font-display text-xl font-bold tracking-tight text-foreground mb-1">
          {t.wizard.loaderTitle}
        </h3>
        <p className="text-xs text-muted-foreground mb-5">{t.wizard.loaderSubtitle}</p>

        {/* Progress Bar */}
        <div className="w-full bg-secondary border border-border/50 rounded-full h-1.5 mb-5 overflow-hidden">
          <div
            className="bg-primary h-full rounded-full transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Sequence Steps */}
        <div className="space-y-3 text-left">
          {steps.map((step, idx) => {
            const isDone = activeStep > idx;
            const isCurrent = activeStep === idx;
            const Icon = step.icon;

            return (
              <div
                key={step.id}
                className={`flex items-start gap-3 p-3 rounded-2xl border transition-all duration-300 ${
                  isCurrent
                    ? "bg-primary/8 border-primary/30 shadow-2xs"
                    : isDone
                      ? "bg-secondary/50 border-border/70 opacity-90"
                      : "bg-transparent border-transparent opacity-40"
                }`}
              >
                <div
                  className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                    isDone
                      ? "bg-emerald-700 text-white"
                      : isCurrent
                        ? "bg-primary text-primary-foreground animate-pulse"
                        : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {isDone ? <Check size={12} strokeWidth={3} /> : <Icon size={12} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-xs font-bold text-foreground leading-tight">
                    {step.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">{step.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground/80">
          <Clock size={12} />
          <span>Generating 3 distinct options in ~1.5s</span>
        </div>
      </div>
    </div>
  );
}
