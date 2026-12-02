import React from "react";
import { X, RotateCcw, Check, Sparkles, SlidersHorizontal } from "lucide-react";
import { VibeAttributes } from "@/lib/moodbite/types";
import { SENSORY_AXES, type SensoryAxisDefinition } from "@/lib/moodbite/vibeTaxonomy";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerFooter,
} from "@/components/ui/drawer";
import { useTranslation } from "@/lib/i18n";
import { getPreferences, savePreferences } from "@/services/storageService";

interface VibeFineTuneSheetProps {
  isOpen: boolean;
  onClose: () => void;
  attributes: VibeAttributes;
  onChangeAttributes: (attr: VibeAttributes) => void;
  presetName?: string | undefined;
  onResetToDefaults?: (() => void) | undefined;
  hasCustomizations?: boolean | undefined;
}

export function VibeFineTuneSheet({
  isOpen,
  onClose,
  attributes,
  onChangeAttributes,
  presetName,
  onResetToDefaults,
  hasCustomizations = false,
}: VibeFineTuneSheetProps) {
  const { t, tsSensory, tv } = useTranslation();
  const [shearsOnlyMode, setShearsOnlyMode] = React.useState<boolean>(() =>
    Boolean(getPreferences()?.shearsOnlyMode),
  );
  const handleToggleShearsMode = () => {
    const next = !shearsOnlyMode;
    setShearsOnlyMode(next);
    const current = getPreferences();
    savePreferences({ ...current, shearsOnlyMode: next });
  };
  const handleSelectAxisValue = (axisId: keyof Omit<VibeAttributes, "style">, value: string) => {
    const updated: VibeAttributes = {
      ...attributes,
      [axisId]: value,
    };
    // Sync style backwards compatibility
    if (axisId === "dishFormat") {
      updated.style = value;
    }
    onChangeAttributes(updated);
  };

  const handleClearAll = () => {
    onChangeAttributes({
      texture: "",
      flavor: "",
      heatLevel: "",
      heaviness: "",
      dishFormat: "",
      style: "",
    });
  };

  const activeCount = [
    attributes.texture,
    attributes.flavor,
    attributes.heatLevel,
    attributes.heaviness,
    attributes.dishFormat,
  ].filter(Boolean).length;

  const getAxisTitle = (id: string, fallback: string) => {
    switch (id) {
      case "texture":
        return t.vibe.textureTitle || fallback;
      case "flavor":
        return t.vibe.flavorTitle || fallback;
      case "heatLevel":
        return t.vibe.heatTitle || fallback;
      case "heaviness":
        return t.vibe.heavinessTitle || fallback;
      case "dishFormat":
        return t.vibe.formatTitle || fallback;
      default:
        return fallback;
    }
  };

  const getAxisDescription = (id: string, fallback: string) => {
    switch (id) {
      case "texture":
        return t.vibe.textureDesc || fallback;
      case "flavor":
        return t.vibe.flavorDesc || fallback;
      case "heatLevel":
        return t.vibe.heatDesc || fallback;
      case "heaviness":
        return t.vibe.heavinessDesc || fallback;
      case "dishFormat":
        return t.vibe.formatDesc || fallback;
      default:
        return fallback;
    }
  };

  return (
    <Drawer open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="h-[88vh] max-h-[88vh] flex flex-col bg-background/98 backdrop-blur-xl border-t border-border">
        {/* Header */}
        <DrawerHeader className="px-5 pt-3 pb-2 text-left border-b border-border/50 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <SlidersHorizontal size={18} />
              </div>
              <div>
                <DrawerTitle className="text-base font-bold font-display tracking-tight text-foreground flex items-center gap-1.5">
                  {t.vibe.fineTuneTitle}
                  {presetName && (
                    <span className="text-xs font-normal text-muted-foreground">
                      ({tv(presetName)})
                    </span>
                  )}
                </DrawerTitle>
                <DrawerDescription className="text-xs text-muted-foreground">
                  {t.vibe.fineTuneSubtitle}
                </DrawerDescription>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {onResetToDefaults && presetName && hasCustomizations && (
                <button
                  type="button"
                  onClick={onResetToDefaults}
                  className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10 transition-colors"
                  title={t.vibe.resetDefaults}
                >
                  <RotateCcw size={12} />
                  {t.vibe.resetDefaults}
                </button>
              )}
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 transition-colors"
                >
                  {t.common.clearAll}
                </button>
              )}
            </div>
          </div>
        </DrawerHeader>

        {/* Scrollable Axis Options with Top Fade and pb-32 Clearance */}
        <div className="relative flex-1 min-h-0 overflow-hidden">
          {/* Subtle top gradient mask to eliminate divider collision during scroll */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-4 bg-gradient-to-b from-background via-background/80 to-transparent z-10"
          />
          <div
            data-vaul-no-drag
            className="absolute inset-0 overflow-y-auto overscroll-contain touch-pan-y px-5 pt-3 pb-32 space-y-6 hide-scrollbar"
          >
            {/* Zero-Board Kitchen Shears Cleanup Contract Toggle */}
            <div className="rounded-2xl border border-border/75 bg-card p-3.5 flex items-center justify-between gap-3 shadow-2xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <span>✂️</span>
                  <span>{t.vibe.shearsModeTitle}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                  {t.vibe.shearsModeDesc}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={shearsOnlyMode}
                data-testid="toggle-shears-only-mode"
                onClick={handleToggleShearsMode}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer border ${
                  shearsOnlyMode
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-secondary text-muted-foreground border-border/70 hover:text-foreground"
                }`}
              >
                {shearsOnlyMode ? t.vibe.shearsModeOnBadge : t.vibe.shearsModeOffBadge}
              </button>
            </div>

            {SENSORY_AXES.map((axis: SensoryAxisDefinition) => {
              const currentValue = (attributes[axis.id] as string) || "";

              return (
                <div key={axis.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {getAxisTitle(axis.id, axis.title)}
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        {getAxisDescription(axis.id, axis.description)}
                      </p>
                    </div>
                    {currentValue && (
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${axis.colorClass.badge}`}
                      >
                        {tsSensory(currentValue)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {axis.options.map((opt) => {
                      const isSelected =
                        (opt.value === "" && !currentValue) ||
                        opt.value === currentValue ||
                        (opt.label === currentValue && opt.value !== "");

                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => handleSelectAxisValue(axis.id, opt.value)}
                          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer border ${
                            isSelected
                              ? `${axis.colorClass.active} font-semibold shadow-xs scale-[1.02]`
                              : "border-border/70 bg-card text-foreground/80 hover:border-primary/40 hover:bg-muted/50"
                          }`}
                          title={opt.hint}
                        >
                          {opt.emoji && <span className="text-xs">{opt.emoji}</span>}
                          <span>{tsSensory(opt.label)}</span>
                          {isSelected && opt.value !== "" && (
                            <Check size={12} className="opacity-80 ml-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <DrawerFooter className="px-5 py-3 border-t border-border/50 shrink-0 bg-background/95">
          <button
            type="button"
            onClick={onClose}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-sm hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer"
          >
            <Sparkles size={16} />
            {/* Apply Vibe */}
            {t.vibe.applyVibeBtn} (
            {activeCount === 1
              ? t.vibe.oneCustomLever || "1 custom lever"
              : activeCount > 1
                ? t.vibe.customLevers
                  ? t.vibe.customLevers.replace("{count}", String(activeCount))
                  : `${activeCount} custom levers`
                : t.vibe.chefsChoice || "Chef's Choice"}
            )
          </button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
