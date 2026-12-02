import { useState, useEffect, useRef, useMemo, type KeyboardEvent, type FormEvent } from "react";
import { VibeAttributes, UserPreferences } from "@/lib/moodbite/types";
import { Sparkles, SlidersHorizontal, Check } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { getPreferences } from "@/services/storageService";
import {
  SENSORY_AXES,
  ENHANCED_VIBE_PRESETS,
  parseCravingToSensoryAxes,
  type VibePreset as EnhancedVibePreset,
} from "@/lib/moodbite/vibeTaxonomy";
import { VibeFineTuneSheet } from "./VibeFineTuneSheet";

interface VibeSelectorProps {
  vibe: string;
  onChange: (vibe: string) => void;
  attributes: VibeAttributes;
  onChangeAttributes: (attr: VibeAttributes) => void;
  cuisine?: string;
  onChangeCuisine?: (cuisine: string) => void;
  hideTitle?: boolean;
}

export interface VibePreset {
  id: string;
  label: string;
  emoji: string;
  texture?: string | undefined;
  flavor?: string | undefined;
  heatLevel?: string | undefined;
  heaviness?: string | undefined;
  dishFormat?: string | undefined;
  style?: string | undefined;
}

export const VIBE_PRESETS: VibePreset[] = ENHANCED_VIBE_PRESETS.map((p) => ({
  id: p.id,
  label: p.label,
  emoji: p.emoji,
  texture: p.attributes.texture,
  flavor: p.attributes.flavor,
  heatLevel: p.attributes.heatLevel,
  heaviness: p.attributes.heaviness,
  dishFormat: p.attributes.dishFormat,
  style: p.attributes.style || p.attributes.dishFormat,
}));

export const CUISINE_OPTIONS = [
  "Any / Auto",
  "Mediterranean",
  "East Asian",
  "Latin / Warm",
  "Nordic / Cozy",
] as const;

export function VibeSelector({
  vibe,
  onChange,
  attributes,
  onChangeAttributes,
  cuisine = "Any / Auto",
  onChangeCuisine,
  hideTitle = false,
}: VibeSelectorProps) {
  const { t, tv, tCuisine, tsSensory } = useTranslation();
  const [fineTuneOpen, setFineTuneOpen] = useState(false);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);

  useEffect(() => {
    setPrefs(getPreferences());
  }, []);

  const handleVibeTextChange = (val: string) => {
    onChange(val);
    // Intelligent natural language craving inference
    const updated = parseCravingToSensoryAxes(val, attributes);
    onChangeAttributes(updated);
  };

  const currentMatchedPreset = useMemo(() => {
    return VIBE_PRESETS.find((p) => p.id.toLowerCase() === vibe.trim().toLowerCase());
  }, [vibe]);

  const hasCustomizations = useMemo(() => {
    if (!currentMatchedPreset) return false;
    return (
      (attributes.texture && attributes.texture !== currentMatchedPreset.texture) ||
      (attributes.flavor && attributes.flavor !== currentMatchedPreset.flavor) ||
      (attributes.heatLevel && attributes.heatLevel !== currentMatchedPreset.heatLevel) ||
      (attributes.heaviness && attributes.heaviness !== currentMatchedPreset.heaviness) ||
      (attributes.dishFormat && attributes.dishFormat !== currentMatchedPreset.dishFormat)
    );
  }, [attributes, currentMatchedPreset]);

  const handleSelectPreset = (preset: VibePreset) => {
    if (vibe === preset.id) {
      onChange("");
      onChangeAttributes({
        texture: "",
        flavor: "",
        heatLevel: "",
        heaviness: "",
        dishFormat: "",
        style: "",
      });
    } else {
      onChange(preset.id);
      onChangeAttributes({
        texture: preset.texture || "",
        flavor: preset.flavor || "",
        heatLevel: preset.heatLevel || "",
        heaviness: preset.heaviness || "",
        dishFormat: preset.dishFormat || preset.style || "",
        style: preset.style || preset.dishFormat || "",
      });
    }
  };

  const handleResetToPresetDefaults = () => {
    if (!currentMatchedPreset) return;
    onChangeAttributes({
      texture: currentMatchedPreset.texture || "",
      flavor: currentMatchedPreset.flavor || "",
      heatLevel: currentMatchedPreset.heatLevel || "",
      heaviness: currentMatchedPreset.heaviness || "",
      dishFormat: currentMatchedPreset.dishFormat || currentMatchedPreset.style || "",
      style: currentMatchedPreset.style || currentMatchedPreset.dishFormat || "",
    });
  };

  const sortedVibes = [...VIBE_PRESETS].sort((a, b) => {
    if (!prefs?.pantryMemoryEnabled) return 0;
    const scoreA = prefs.vibeAffinity[a.id] || 0;
    const scoreB = prefs.vibeAffinity[b.id] || 0;
    return scoreB - scoreA;
  });

  const sortedCuisines = [...CUISINE_OPTIONS].sort((a, b) => {
    if (!prefs?.pantryMemoryEnabled || a === "Any / Auto") return 0;
    if (b === "Any / Auto") return 1;
    const scoreA = prefs.categoryAffinity[a] || 0;
    const scoreB = prefs.categoryAffinity[b] || 0;
    return scoreB - scoreA;
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const lastVibeSubmitTimeRef = useRef(0);

  const handleVibeSubmit = (e?: React.SyntheticEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const now = Date.now();
    if (now - lastVibeSubmitTimeRef.current < 150) return;
    lastVibeSubmitTimeRef.current = now;

    const trimmed = vibe.trim();
    const matchedPreset = VIBE_PRESETS.find(
      (p) =>
        p.id.toLowerCase() === trimmed.toLowerCase() ||
        p.label.toLowerCase() === trimmed.toLowerCase(),
    );
    if (matchedPreset) {
      onChange(matchedPreset.id);
      onChangeAttributes({
        texture: matchedPreset.texture || "",
        flavor: matchedPreset.flavor || "",
        heatLevel: matchedPreset.heatLevel || "",
        heaviness: matchedPreset.heaviness || "",
        dishFormat: matchedPreset.dishFormat || matchedPreset.style || "",
        style: matchedPreset.style || matchedPreset.dishFormat || "",
      });
    } else {
      handleVibeTextChange(trimmed);
    }

    inputRef.current?.blur();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.nativeEvent as unknown as { isComposing?: boolean })?.isComposing) {
      return;
    }
    if (
      e.key === "Enter" ||
      e.keyCode === 13 ||
      (e as unknown as { which?: number }).which === 13
    ) {
      handleVibeSubmit(e);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    handleVibeSubmit(e);
  };

  // Extract active sensory dimensions for summary display
  const activeSensoryBadges = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      value: string;
      emoji?: string | undefined;
      badgeClass: string;
    }> = [];

    SENSORY_AXES.forEach((axis) => {
      const val = (attributes[axis.id] as string) || "";
      if (val && val !== "Zero Heat") {
        const opt = axis.options.find((o) => o.value === val || o.label === val);
        list.push({
          id: axis.id,
          title: axis.title,
          value: opt?.label ? tsSensory(opt.label) : tsSensory(val),
          emoji: opt?.emoji,
          badgeClass: axis.colorClass.badge,
        });
      } else if (val === "Zero Heat" && currentMatchedPreset?.heatLevel === "Zero Heat") {
        // Only show Zero Heat if explicitly set or curious
        const opt = axis.options.find((o) => o.value === "Zero Heat");
        list.push({
          id: axis.id,
          title: axis.title,
          value: tsSensory("Zero Heat"),
          emoji: opt?.emoji || "🌿",
          badgeClass: axis.colorClass.badge,
        });
      }
    });

    return list;
  }, [attributes, currentMatchedPreset, tsSensory]);

  return (
    <section className={hideTitle ? "" : "mb-6"}>
      {!hideTitle && (
        <label htmlFor="vibe-input" className="mb-2 block font-display text-base font-semibold">
          {t.vibe.theVibe || "The Vibe"}
        </label>
      )}
      <form onSubmit={handleSubmit} className="relative mb-3.5 w-full min-w-0">
        <input
          ref={inputRef}
          id="vibe-input"
          type="text"
          enterKeyHint="done"
          autoComplete="off"
          placeholder={t.vibe.cravingPlaceholder}
          className={`w-full min-w-0 rounded-2xl border border-border/80 bg-card px-4 py-3.5 text-sm font-medium text-foreground shadow-xs ring-primary/20 placeholder:text-muted-foreground/65 placeholder:italic placeholder:truncate focus:outline-none focus:ring-2 focus:border-primary transition-all ${
            vibe.trim() ? "pr-20" : ""
          }`}
          value={vibe}
          onChange={(e) => handleVibeTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        {vibe.trim() && (
          <button
            type="submit"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition-all hover:opacity-95 active:scale-95 cursor-pointer shrink-0"
            aria-label={t.vibe.confirmVibeAria || "Confirm vibe"}
          >
            {/* Done */}
            {t.common.done}
          </button>
        )}
        <button type="submit" className="sr-only" tabIndex={-1}>
          Set Vibe
        </button>
      </form>

      {/* Horizontal Hero Carousel for Vibe Presets */}
      <div className="mb-4 relative">
        <div className="flex gap-3 overflow-x-auto pb-2.5 pt-1 snap-x snap-mandatory hide-scrollbar -mx-1.5 px-2 scroll-px-2">
          {sortedVibes.map((preset) => {
            const isSelected = vibe === preset.id;
            const isTop =
              prefs?.pantryMemoryEnabled &&
              (prefs.vibeAffinity[preset.id] || 0) > 0 &&
              preset.id === sortedVibes[0]?.id;

            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectPreset(preset)}
                className={`snap-center shrink-0 w-44 sm:w-48 text-left rounded-2xl p-3.5 border transition-all duration-200 cursor-pointer active:scale-[0.98] flex flex-col justify-between ${
                  isSelected
                    ? "bg-primary text-primary-foreground border-primary shadow-md ring-2 ring-primary/25 scale-[1.01]"
                    : isTop
                      ? "editorial-card border-primary/35 hover:border-primary/55 hover:bg-secondary/30"
                      : "editorial-card hover:border-primary/30 hover:bg-secondary/25"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-lg leading-none transition-transform ${
                        isSelected
                          ? "bg-white/15 border border-white/20 shadow-2xs"
                          : "bg-secondary/80 border border-border/60"
                      }`}
                    >
                      {preset.emoji}
                    </span>
                    <div className="flex items-center gap-1">
                      {isTop && !isSelected && (
                        <span className="flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">
                          <Sparkles size={9} />
                          {t.vibe.favBadge || "Fav"}
                        </span>
                      )}
                      {isSelected && (
                        <span className="flex items-center justify-center h-5 w-5 rounded-full bg-white/20 text-primary-foreground">
                          <Check size={12} className="stroke-[3]" />
                        </span>
                      )}
                    </div>
                  </div>
                  <h4
                    className={`font-display text-[15px] font-bold tracking-normal leading-snug line-clamp-1 ${
                      isSelected ? "text-primary-foreground" : "text-foreground"
                    }`}
                  >
                    {tv(preset.label)}
                  </h4>
                </div>

                {/* Editorial Tonal Sensory Axis Profiles */}
                <div
                  className={`mt-3 pt-2.5 border-t space-y-1.5 ${
                    isSelected ? "border-white/20" : "border-border/50"
                  }`}
                >
                  {preset.texture && (
                    <div className="flex items-center justify-between text-[11px] gap-1 min-w-0">
                      <span
                        className={`shrink-0 ${
                          isSelected
                            ? "text-primary-foreground/75 font-medium"
                            : "text-muted-foreground"
                        }`}
                      >
                        {/* Texture */}
                        {t.vibe.axisTexture || "Texture"}
                      </span>
                      <span
                        className={`font-semibold px-1.5 py-0.5 rounded-md text-[10.5px] leading-tight truncate max-w-[125px] ${
                          isSelected
                            ? "bg-white/20 text-primary-foreground"
                            : "bg-secondary text-foreground/90 border border-border/50"
                        }`}
                        title={tsSensory(preset.texture)}
                      >
                        {tsSensory(preset.texture)}
                      </span>
                    </div>
                  )}
                  {preset.flavor && (
                    <div className="flex items-center justify-between text-[11px] gap-1 min-w-0">
                      <span
                        className={`shrink-0 ${
                          isSelected
                            ? "text-primary-foreground/75 font-medium"
                            : "text-muted-foreground"
                        }`}
                      >
                        {/* Flavor */}
                        {t.vibe.axisFlavor || "Flavor"}
                      </span>
                      <span
                        className={`font-semibold px-1.5 py-0.5 rounded-md text-[10.5px] leading-tight truncate max-w-[125px] ${
                          isSelected
                            ? "bg-white/20 text-primary-foreground"
                            : "bg-secondary text-foreground/90 border border-border/50"
                        }`}
                        title={tsSensory(preset.flavor)}
                      >
                        {tsSensory(preset.flavor)}
                      </span>
                    </div>
                  )}
                  {preset.heatLevel && (
                    <div className="flex items-center justify-between text-[11px] gap-1 min-w-0">
                      <span
                        className={`shrink-0 ${
                          isSelected
                            ? "text-primary-foreground/75 font-medium"
                            : "text-muted-foreground"
                        }`}
                      >
                        {/* Heat */}
                        {t.vibe.axisHeat || "Heat"}
                      </span>
                      <span
                        className={`font-semibold px-1.5 py-0.5 rounded-md text-[10.5px] leading-tight truncate max-w-[125px] ${
                          isSelected
                            ? "bg-white/20 text-primary-foreground"
                            : "bg-secondary text-foreground/90 border border-border/50"
                        }`}
                        title={tsSensory(preset.heatLevel)}
                      >
                        {tsSensory(preset.heatLevel)}
                      </span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cuisine Filter Selector with Horizontal Scroll Edge Fade */}
      <div className="mb-4">
        <label className="mb-2 block editorial-kicker">{t.vibe.cuisinePreference}</label>
        <div className="relative">
          <div className="flex gap-2 overflow-x-auto pb-1 hide-scrollbar pr-6">
            {sortedCuisines.map((c) => {
              const isSelected = cuisine === c;
              const isTop =
                prefs?.pantryMemoryEnabled &&
                c !== "Any / Auto" &&
                (prefs.categoryAffinity[c] || 0) > 0 &&
                c === sortedCuisines.find((x) => x !== "Any / Auto");

              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onChangeCuisine?.(c)}
                  className={`flex items-center gap-1.5 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                    isSelected
                      ? "bg-foreground text-background shadow-xs"
                      : isTop
                        ? "border border-primary/40 bg-primary/5 text-primary hover:border-primary/60"
                        : "border border-border/70 bg-card text-muted-foreground hover:text-foreground hover:border-border"
                  }`}
                >
                  {tCuisine(c)}
                  {isTop && !isSelected && <Sparkles size={11} className="text-primary/80" />}
                </button>
              );
            })}
          </div>
          {/* Subtle right-edge fade indicator */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-1 w-8 bg-gradient-to-l from-background to-transparent z-10"
          />
        </div>
      </div>

      {/* 5-Axis Vibe Breakdown Summary Card with Fine-Tune Trigger */}
      {(vibe || activeSensoryBadges.length > 0) && (
        <div className="editorial-card rounded-2xl p-3.5 mt-2 space-y-2.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-2 flex-wrap min-w-0">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="editorial-kicker">{t.vibe.vibeBreakdown || "Vibe Breakdown"}</span>
              {hasCustomizations && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 shrink-0">
                  {t.vibe.customized || "Customized"}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFineTuneOpen(true)}
              className="flex items-center gap-1.5 rounded-full bg-secondary hover:bg-secondary/80 border border-border/60 px-3 py-1 text-[11px] font-semibold text-foreground transition-all cursor-pointer active:scale-[0.98] shrink-0"
            >
              <SlidersHorizontal size={11} className="text-primary shrink-0" />
              <span>{t.vibe.fineTuneBtn || "Fine-Tune"}</span>
            </button>
          </div>

          {/* Active Sensory Pill Badges */}
          <div className="flex flex-wrap gap-1.5">
            {activeSensoryBadges.map((badge) => (
              <button
                key={badge.id}
                type="button"
                onClick={() => setFineTuneOpen(true)}
                className={`flex items-center gap-1.5 text-[11px] font-semibold rounded-full px-2.5 py-1 border transition-all hover:opacity-90 active:scale-95 cursor-pointer ${badge.badgeClass}`}
                title={t.vibe.clickToAdjustTooltip.replace("{title}", badge.title)}
              >
                {badge.emoji && <span className="text-xs">{badge.emoji}</span>}
                <span>{badge.value}</span>
              </button>
            ))}

            {activeSensoryBadges.length === 0 && (
              <button
                type="button"
                onClick={() => setFineTuneOpen(true)}
                className="text-xs text-muted-foreground italic hover:text-foreground flex items-center gap-1 cursor-pointer"
              >
                <span>
                  {t.vibe.fineTuneEmptyHint.replace("{btn}", t.vibe.fineTuneBtn || "Fine-Tune")}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 5-Axis Fine-Tune Bottom Sheet */}
      <VibeFineTuneSheet
        isOpen={fineTuneOpen}
        onClose={() => setFineTuneOpen(false)}
        attributes={attributes}
        onChangeAttributes={onChangeAttributes}
        presetName={currentMatchedPreset?.label || vibe.trim() || undefined}
        onResetToDefaults={handleResetToPresetDefaults}
        hasCustomizations={Boolean(hasCustomizations)}
      />
    </section>
  );
}
