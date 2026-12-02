import React from "react";
import {
  AlertTriangle,
  Ban,
  Brain,
  Flame,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { UserPreferences } from "@/lib/moodbite/types";
import { detectLocalNanoAiAvailability } from "@/lib/moodbite/engine";
import { useTranslation } from "@/lib/i18n";
import {
  SettingsActionRow,
  SettingsChipInput,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from "./SettingsPrimitives";

const ALLERGEN_EXCLUSION_OPTIONS = [
  { id: "gluten", label: "Gluten-Free" },
  { id: "dairy", label: "Dairy-Free" },
  { id: "peanuts", label: "Peanut-Free" },
  { id: "tree_nuts", label: "Tree Nut-Free" },
  { id: "shellfish", label: "Shellfish-Free" },
  { id: "fish", label: "Fish-Free" },
  { id: "eggs", label: "Egg-Free" },
  { id: "soy", label: "Soy-Free" },
  { id: "sesame", label: "Sesame-Free" },
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "pork", label: "Pork-Free" },
  { id: "alcohol", label: "Alcohol-Free" },
  { id: "mushroom", label: "Mushroom-Free" },
  { id: "cilantro", label: "Cilantro-Free" },
  { id: "allium", label: "Low-FODMAP / Allium-Free" },
  { id: "nightshades", label: "Nightshade-Free" },
  { id: "caffeine", label: "Caffeine-Free" },
] as const;

interface PantryMemorySectionProps {
  prefs: UserPreferences;
  newStaple: string;
  newDisliked: string;
  topIngredients: string[];
  topVibe: string;
  topCategory: string;
  topCuisine: string;
  topArchetype: string;
  onNewStapleChange: (value: string) => void;
  onNewDislikedChange: (value: string) => void;
  onToggleMemory: () => void;
  onAddStaple: (e: React.FormEvent) => void;
  onRemoveStaple: (staple: string) => void;
  onAddDisliked: (e: React.FormEvent) => void;
  onRemoveDisliked: (item: string) => void;
  onRequestReset: () => void;
}

export function PantryMemorySection({
  prefs,
  newStaple,
  newDisliked,
  topIngredients,
  topVibe,
  topCategory,
  topCuisine,
  topArchetype,
  onNewStapleChange,
  onNewDislikedChange,
  onToggleMemory,
  onAddStaple,
  onRemoveStaple,
  onAddDisliked,
  onRemoveDisliked,
  onRequestReset,
}: PantryMemorySectionProps) {
  const { t, ti } = useTranslation();

  return (
    <SettingsSection title={t.settings.pantryMemory} icon={<Brain size={16} />}>
      <SettingsRow
        title={t.settings.smartPantryMemory}
        description={t.settings.smartPantryMemoryDesc}
        control={
          <SettingsSwitch
            checked={prefs.pantryMemoryEnabled}
            onToggle={onToggleMemory}
            ariaLabel={t.settings.smartPantryMemory}
          />
        }
      />

      {/* Always Assume Staples */}
      <div className="px-4 py-4 space-y-3">
        <div className="space-y-0.5">
          <h4 className="text-sm font-medium text-foreground">{t.settings.alwaysAssumeStaples}</h4>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.alwaysAssumeStaplesDesc}
          </p>
        </div>

        <SettingsChipInput
          items={prefs.alwaysAssumeStaples}
          renderLabel={(staple) => ti(staple)}
          placeholder={t.settings.staplePlaceholder}
          value={newStaple}
          onChange={onNewStapleChange}
          onAdd={onAddStaple}
          onRemove={onRemoveStaple}
          addAriaLabel={t.settings.addStapleAria}
          removeAriaLabelPrefix={t.settings.removeStapleAriaPrefix}
          chipTone="neutral"
        />
      </div>

      {/* Disliked Ingredients (Soft Preference Avoidance) */}
      <div className="px-4 py-4 space-y-3">
        <div className="space-y-0.5">
          <h4 className="text-sm font-medium text-foreground">{t.settings.dislikedIngredients}</h4>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.dislikedIngredientsDesc}
          </p>
        </div>

        <SettingsChipInput
          items={prefs.dislikedIngredients || []}
          renderLabel={(item) => ti(item)}
          placeholder={t.settings.dislikedPlaceholder}
          value={newDisliked}
          onChange={onNewDislikedChange}
          onAdd={onAddDisliked}
          onRemove={onRemoveDisliked}
          addAriaLabel={t.settings.addDislikedAria}
          removeAriaLabelPrefix={t.settings.removeDislikedAriaPrefix}
          chipTone="amber"
        />
      </div>

      {/* Learning Insights Summary */}
      {prefs.pantryMemoryEnabled && (
        <div className="px-4 py-4 space-y-3">
          <h4 className="text-sm font-medium text-foreground">{t.settings.learningInsights}</h4>
          <div className="rounded-xl border border-border/60 bg-muted/30 divide-y divide-border/50 overflow-hidden">
            <div className="grid grid-cols-2 divide-x divide-border/50">
              <div className="px-3 py-2.5 min-w-0">
                <p className="editorial-kicker truncate">{t.settings.topVibe}</p>
                <p className="mt-0.5 text-xs font-semibold text-foreground truncate">{topVibe}</p>
              </div>
              <div className="px-3 py-2.5 min-w-0">
                <p className="editorial-kicker truncate">{t.settings.topCategory}</p>
                <p className="mt-0.5 text-xs font-semibold text-foreground truncate">
                  {topCategory}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-border/50">
              <div className="px-3 py-2.5 min-w-0">
                <p className="editorial-kicker truncate">{t.settings.topCuisine}</p>
                <p className="mt-0.5 text-xs font-semibold text-foreground truncate">
                  {topCuisine}
                </p>
              </div>
              <div className="px-3 py-2.5 min-w-0">
                <p className="editorial-kicker truncate">{t.settings.topTechnique}</p>
                <p
                  className={`mt-0.5 text-xs font-semibold text-foreground truncate ${
                    topArchetype !== t.settings.noneYet ? "capitalize" : ""
                  }`}
                >
                  {topArchetype}
                </p>
              </div>
            </div>
            <div className="px-3 py-2.5 min-w-0">
              <p className="editorial-kicker truncate">{t.settings.frequentIngredients}</p>
              <p className="mt-0.5 text-xs font-semibold text-foreground truncate">
                {topIngredients.length > 0 ? topIngredients.join(", ") : t.settings.noneYet}
              </p>
            </div>
          </div>
        </div>
      )}

      <SettingsActionRow
        icon={<RotateCcw size={15} />}
        title={t.settings.resetKitchenMemory}
        tone="destructive"
        onClick={onRequestReset}
        trailing={<span />}
      />
    </SettingsSection>
  );
}

interface DietaryPreferencesSectionProps {
  prefs: UserPreferences;
  newCustomBlock: string;
  onNewCustomBlockChange: (value: string) => void;
  onSave: (nextPrefs: UserPreferences) => void;
  onAddCustomBlock: (e: React.FormEvent) => void;
  onRemoveCustomBlock: (block: string) => void;
}

export function DietaryPreferencesSection({
  prefs,
  newCustomBlock,
  onNewCustomBlockChange,
  onSave,
  onAddCustomBlock,
  onRemoveCustomBlock,
}: DietaryPreferencesSectionProps) {
  const { t, ta, ti } = useTranslation();
  const excludedCount = (prefs.excludedAllergens || []).length;
  const [localAiAvailable, setLocalAiAvailable] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let active = true;
    void detectLocalNanoAiAvailability().then((res) => {
      if (active) setLocalAiAvailable(res.available);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <SettingsSection
      title={t.settings.preferencesAndDefaults}
      icon={<SlidersHorizontal size={16} />}
    >
      <SettingsRow
        icon={<WifiOff size={15} />}
        title={t.settings.forceOfflineMode}
        description={t.settings.forceOfflineModeDesc}
        control={
          <SettingsSwitch
            checked={prefs.forceOfflineMode}
            onToggle={() => onSave({ ...prefs, forceOfflineMode: !prefs.forceOfflineMode })}
            ariaLabel={t.settings.forceOfflineMode}
          />
        }
      />

      <SettingsRow
        icon={<Sparkles size={15} />}
        title={t.settings.localAiPolish}
        description={t.settings.localAiPolishDesc}
        control={
          <SettingsSwitch
            checked={prefs.enableLocalAiPolish === true}
            onToggle={() => onSave({ ...prefs, enableLocalAiPolish: !prefs.enableLocalAiPolish })}
            ariaLabel={t.settings.localAiPolish}
          />
        }
      >
        {localAiAvailable === false ? (
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {t.settings.localAiUnavailableHint}
          </p>
        ) : null}
      </SettingsRow>

      <SettingsRow
        icon={<Flame size={15} />}
        title={t.settings.approxNutrition}
        description={t.settings.approxNutritionDesc}
        control={
          <SettingsSwitch
            checked={prefs.showNutrition}
            onToggle={() => onSave({ ...prefs, showNutrition: !prefs.showNutrition })}
            ariaLabel={t.settings.approxNutrition}
          />
        }
      >
        <div className="rounded-xl border border-border/60 bg-muted/35 px-3.5 py-2.5 text-xs text-muted-foreground space-y-1">
          <p className="font-semibold text-foreground">{t.settings.macroDisclaimerTitle}</p>
          <p className="leading-relaxed">{t.settings.macroDisclaimerBody}</p>
        </div>
      </SettingsRow>

      {/* Allergen & Dietary Hard Exclusions */}
      <div className="px-4 py-4 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-sm font-medium text-foreground">{t.settings.allergenHardBlocks}</h4>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t.settings.allergenHardBlocksDesc}
            </p>
          </div>
          {excludedCount > 0 && (
            <span className="shrink-0 rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive tabular-nums">
              {excludedCount}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {ALLERGEN_EXCLUSION_OPTIONS.map((option) => {
            const isChecked = (prefs.excludedAllergens || []).includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isChecked}
                onClick={() => {
                  const current = prefs.excludedAllergens || [];
                  const next = isChecked
                    ? current.filter((x) => x !== option.id)
                    : [...current, option.id];
                  onSave({ ...prefs, excludedAllergens: next });
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  isChecked
                    ? "bg-destructive/10 text-destructive border-destructive/30 font-semibold"
                    : "bg-background/70 text-muted-foreground border-border/80 hover:text-foreground hover:border-border hover:bg-muted/40"
                }`}
              >
                {isChecked ? <Ban size={12} /> : <Plus size={12} className="opacity-70" />}
                <span>{ta(option.id) || option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Dietary Restrictions & Safety Notice */}
      <div className="px-4 py-4 space-y-3">
        <div className="space-y-0.5">
          <h4 className="text-sm font-medium text-foreground">
            {t.settings.customDietaryRestrictions}
          </h4>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.customDietaryDesc}
          </p>
        </div>

        <SettingsChipInput
          items={prefs.customDietaryBlocks || []}
          renderLabel={(block) => ti(block)}
          placeholder={t.settings.customRestrictionPlaceholder}
          value={newCustomBlock}
          onChange={onNewCustomBlockChange}
          onAdd={onAddCustomBlock}
          onRemove={onRemoveCustomBlock}
          addAriaLabel={t.settings.addDietaryBlockAria}
          removeAriaLabelPrefix={t.settings.removeDietaryBlockAriaPrefix}
          chipTone="destructive"
          chipIcon={<Ban size={11} />}
        />

        <div className="rounded-xl border border-amber-500/25 bg-amber-500/6 px-3.5 py-2.5 text-[11px] text-muted-foreground leading-relaxed flex items-start gap-2.5">
          <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span className="font-semibold text-foreground block">
              {t.settings.allergyNoticeTitle}
            </span>
            <span>{t.settings.allergyNoticeBody}</span>
          </div>
        </div>
      </div>
    </SettingsSection>
  );
}
