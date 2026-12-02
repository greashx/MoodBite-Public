import { useEffect, useState } from "react";
import { Calendar, Check, Flame, Sparkles, Clock, Layers } from "lucide-react";
import type { PantryItem } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";

interface ThreeNightPlanLoaderProps {
  pantry: PantryItem[];
  servings?: number;
  vibeText?: string;
  isExiting?: boolean;
}

interface StepItem {
  id: number;
  title: string;
  detail: string;
  icon: typeof Calendar;
}

export function ThreeNightPlanLoader({
  pantry,
  servings = 2,
  vibeText,
  isExiting = false,
}: ThreeNightPlanLoaderProps) {
  const { t, ti } = useTranslation();
  const [activeStep, setActiveStep] = useState(0);
  const [progress, setProgress] = useState(18);

  const previewNames = pantry
    .slice(0, 3)
    .map((p) => ti(p.name))
    .join(", ");
  const preview = `${previewNames}${pantry.length > 3 ? "..." : ""}`;
  const portionUnit = servings === 1 ? t.wizard.portionOne : t.wizard.portionMany;

  const steps: StepItem[] = [
    {
      id: 0,
      title: t.wizard.planLoaderStep1Title,
      detail: t.wizard.planLoaderStep1Detail
        .replace("{count}", String(pantry.length))
        .replace("{preview}", preview),
      icon: Layers,
    },
    {
      id: 1,
      title: t.wizard.planLoaderStep2Title,
      detail: t.wizard.planLoaderStep2Detail
        .replace("{servings}", String(servings))
        .replace("{unit}", portionUnit),
      icon: Flame,
    },
    {
      id: 2,
      title: t.wizard.planLoaderStep3Title,
      detail: t.wizard.planLoaderStep3Detail.replace(
        "{vibe}",
        vibeText || t.wizard.planLoaderVibeFallback,
      ),
      icon: Sparkles,
    },
  ];

  useEffect(() => {
    const t1 = setTimeout(() => {
      setActiveStep(1);
      setProgress(58);
    }, 500);

    const t2 = setTimeout(() => {
      setActiveStep(2);
      setProgress(90);
    }, 1200);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <div
      data-testid="three-night-plan-loader"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-background/88 backdrop-blur-md px-6 transition-opacity duration-300 ease-out motion-reduce:transition-none ${
        isExiting ? "opacity-0 pointer-events-none" : "opacity-100 animate-in fade-in duration-200"
      }`}
    >
      <div className="editorial-card w-full max-w-sm rounded-3xl p-6 shadow-2xl text-center relative overflow-hidden">
        {/* Subtle Botanical Glow */}
        <div className="absolute -top-16 -left-16 w-36 h-36 bg-emerald-700/12 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-36 h-36 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

        {/* Animated Icon Header */}
        <div className="mx-auto mb-4 relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-emerald-700/12 text-emerald-700 dark:text-emerald-400 border border-emerald-700/25 shadow-2xs">
          <Calendar size={30} className="editorial-float" />
          <span className="absolute -top-1 -right-1 flex h-4 w-4">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-600 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-700 text-[9px] font-bold text-white items-center justify-center">
              3
            </span>
          </span>
        </div>

        <span className="editorial-kicker text-emerald-700 dark:text-emerald-400 block mb-1">
          {t.wizard.planLoaderKicker}
        </span>
        <h3 className="font-display text-xl font-bold tracking-tight text-foreground mb-1">
          {t.wizard.planLoaderTitle}
        </h3>
        <p className="text-xs text-muted-foreground mb-5">{t.wizard.planLoaderSubtitle}</p>

        {/* Progress Bar */}
        <div className="w-full bg-secondary border border-border/50 rounded-full h-1.5 mb-5 overflow-hidden">
          <div
            className="bg-emerald-700 h-full rounded-full transition-all duration-500 ease-out"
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
                    ? "bg-emerald-700/10 border-emerald-700/30 shadow-2xs"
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
                        ? "bg-emerald-700 text-white animate-pulse"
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
          <span>{t.wizard.planLoaderFooter}</span>
        </div>
      </div>
    </div>
  );
}
