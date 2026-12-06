import React, { useState, useEffect } from "react";
import { ChevronLeft, Monitor, RotateCcw, Trash2 } from "lucide-react";
import type { UserPreferences, ThemePreference } from "@/lib/moodbite/types";
import { useTranslation, type AppLanguage } from "@/lib/i18n";
import { getAppDebugInfo } from "@/lib/version";
import { applyTheme } from "@/lib/theme";
import { triggerLightHaptic } from "@/lib/native/haptics";
import { useHardwareBackButton } from "@/lib/native/backButton";
import { getVoiceSettings, type KitchenVoiceSettings } from "@/lib/moodbite/kitchenSpeech";
import {
  getPreferences,
  savePreferences,
  DEFAULT_PREFERENCES,
  clearPreferences,
  exportAllUserData,
  eraseAllUserData,
} from "@/services/storageService";
import { LocalRepository } from "@/services/localRepository";
import {
  createHousehold,
  getLocalHouseholdConnection,
  joinHouseholdByCode,
  leaveHousehold,
  type LocalHouseholdConnection,
} from "@/services/householdSyncService";
import { toast } from "sonner";
import { VoiceSettingsDialog } from "./moodbite/VoiceSettingsDialog";
import { SettingsSection } from "./settings/SettingsPrimitives";
import {
  DisplayAppearanceControls,
  LanguageSection,
  MeasurementAndCurrencyControls,
} from "./settings/LanguageAndDisplaySection";
import { VoiceAndAudioControls } from "./settings/VoiceAndAudioSection";
import { HouseholdSyncSection } from "./settings/HouseholdSyncSection";
import { AiProviderSection } from "./settings/AiProviderSection";
import {
  DietaryPreferencesSection,
  PantryMemorySection,
} from "./settings/KitchenAndDietarySection";
import { LegalDocumentModal, PrivacyAndAboutSection } from "./settings/PrivacyAndAboutSection";

interface SettingsViewProps {
  onClose: () => void;
}

export function SettingsView({ onClose }: SettingsViewProps) {
  const { lang, setLang, t, ti } = useTranslation();
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [newStaple, setNewStaple] = useState("");
  const [newCustomBlock, setNewCustomBlock] = useState("");
  const [newDisliked, setNewDisliked] = useState("");
  const [sensoryCuesEnabled, setSensoryCuesEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.localStorage) return true;
    try {
      return window.localStorage.getItem("moodbite_sensory_hidden") !== "true";
    } catch {
      return true;
    }
  });
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showEraseConfirm, setShowEraseConfirm] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [voiceSettings, setVoiceSettings] = useState<KitchenVoiceSettings>(() =>
    getVoiceSettings(),
  );
  const [activeLegalDoc, setActiveLegalDoc] = useState<"privacy" | "terms" | null>(null);
  const [householdConn, setHouseholdConn] = useState<LocalHouseholdConnection | null>(() =>
    getLocalHouseholdConnection(),
  );
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [householdBusy, setHouseholdBusy] = useState(false);

  const debugInfo = getAppDebugInfo();

  useEffect(() => {
    setPrefs(getPreferences());
  }, []);

  useHardwareBackButton(
    () => {
      setActiveLegalDoc(null);
      return true;
    },
    Boolean(activeLegalDoc),
    45,
  );
  useHardwareBackButton(
    () => {
      setShowResetConfirm(false);
      return true;
    },
    showResetConfirm,
    45,
  );
  useHardwareBackButton(
    () => {
      setShowEraseConfirm(false);
      return true;
    },
    showEraseConfirm,
    45,
  );
  useHardwareBackButton(
    () => {
      setShowVoiceSettings(false);
      return true;
    },
    showVoiceSettings,
    45,
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showResetConfirm || showEraseConfirm) {
        setShowResetConfirm(false);
        setShowEraseConfirm(false);
        return;
      }
      if (!showVoiceSettings && !activeLegalDoc) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showResetConfirm, showEraseConfirm, showVoiceSettings, activeLegalDoc, onClose]);

  useEffect(() => {
    const handleSensorySync = () => {
      try {
        setSensoryCuesEnabled(window.localStorage.getItem("moodbite_sensory_hidden") !== "true");
      } catch {
        // ignore
      }
    };
    window.addEventListener("storage", handleSensorySync);
    window.addEventListener("moodbite_sensory_change", handleSensorySync);
    return () => {
      window.removeEventListener("storage", handleSensorySync);
      window.removeEventListener("moodbite_sensory_change", handleSensorySync);
    };
  }, []);

  const handleSave = (newPrefs: UserPreferences) => {
    setPrefs(newPrefs);
    savePreferences(newPrefs);
  };

  const handleCopyDebugInfo = async () => {
    const text = `MoodBite v${debugInfo.version} (${debugInfo.build}) | Platform: ${debugInfo.platform} | Env: ${debugInfo.environment}`;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast.success(t.settings.debugCopiedToast);
      } else {
        toast.error(t.settings.debugCopyFailedToast);
      }
    } catch {
      toast.error(t.settings.debugCopyFailedToast);
    }
  };

  const addCustomBlock = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCustomBlock.trim();
    if (!clean) return;
    const current = prefs.customDietaryBlocks || [];
    if (!current.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      handleSave({ ...prefs, customDietaryBlocks: [...current, clean] });
      toast.success(t.settings.addedDietaryBlockToast.replace("{item}", clean));
    }
    setNewCustomBlock("");
  };

  const removeCustomBlock = (block: string) => {
    handleSave({
      ...prefs,
      customDietaryBlocks: (prefs.customDietaryBlocks || []).filter((b) => b !== block),
    });
  };

  const addDislikedIngredient = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newDisliked.trim();
    if (!clean) return;
    const current = prefs.dislikedIngredients || [];
    if (!current.some((d) => d.toLowerCase() === clean.toLowerCase())) {
      handleSave({ ...prefs, dislikedIngredients: [...current, clean] });
      toast.success(t.settings.addedDislikedToast.replace("{item}", clean));
    }
    setNewDisliked("");
  };

  const removeDislikedIngredient = (item: string) => {
    handleSave({
      ...prefs,
      dislikedIngredients: (prefs.dislikedIngredients || []).filter((d) => d !== item),
    });
  };

  const toggleMemory = () => {
    handleSave({ ...prefs, pantryMemoryEnabled: !prefs.pantryMemoryEnabled });
  };

  const handleThemeChange = (newTheme: ThemePreference) => {
    void triggerLightHaptic();
    applyTheme(newTheme, true);
    handleSave({ ...prefs, themePreference: newTheme });
  };

  const toggleHaptics = () => {
    const next = !prefs.hapticsEnabled;
    if (next) {
      void triggerLightHaptic();
    }
    handleSave({ ...prefs, hapticsEnabled: next });
  };

  const toggleSensoryCues = () => {
    const next = !sensoryCuesEnabled;
    setSensoryCuesEnabled(next);
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        if (next) {
          window.localStorage.removeItem("moodbite_sensory_hidden");
        } else {
          window.localStorage.setItem("moodbite_sensory_hidden", "true");
        }
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new CustomEvent("moodbite_sensory_change"));
      } catch {
        // ignore
      }
    }
    void triggerLightHaptic();
    toast.success(next ? t.settings.sensoryCuesEnabledToast : t.settings.sensoryCuesDisabledToast);
  };

  const addStaple = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newStaple.trim();
    if (clean && !prefs.alwaysAssumeStaples.includes(clean)) {
      handleSave({ ...prefs, alwaysAssumeStaples: [...prefs.alwaysAssumeStaples, clean] });
    }
    setNewStaple("");
  };

  const removeStaple = (staple: string) => {
    handleSave({
      ...prefs,
      alwaysAssumeStaples: prefs.alwaysAssumeStaples.filter((s) => s !== staple),
    });
  };

  const handleCreateHousehold = async () => {
    if (householdBusy) return;
    setHouseholdBusy(true);
    try {
      const currentPantry = LocalRepository.getActivePantrySync();
      const conn = await createHousehold(currentPantry);
      setHouseholdConn(conn);
      toast.success(t.settings.householdCreatedToast.replace("{code}", conn.inviteCode));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t.settings.householdCreateErrorToast);
    } finally {
      setHouseholdBusy(false);
    }
  };

  const handleJoinHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (householdBusy || joinCodeInput.trim().length < 6) return;
    setHouseholdBusy(true);
    try {
      const currentPantry = LocalRepository.getActivePantrySync();
      const { connection, mergedPantry } = await joinHouseholdByCode(joinCodeInput, currentPantry);
      await LocalRepository.saveActivePantry(mergedPantry);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("moodbite-household-pantry-merged", { detail: mergedPantry }),
        );
      }
      setHouseholdConn(connection);
      setJoinCodeInput("");
      if (connection.mode === "cloud") {
        toast.success(
          t.settings.householdJoinedCloudToast.replace("{code}", connection.inviteCode),
        );
      } else {
        toast.info(t.settings.householdJoinedLocalToast.replace("{code}", connection.inviteCode));
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t.settings.householdJoinErrorToast);
    } finally {
      setHouseholdBusy(false);
    }
  };

  const handleLeaveHousehold = async () => {
    if (householdBusy) return;
    setHouseholdBusy(true);
    try {
      await leaveHousehold();
      setHouseholdConn(null);
      toast.info(t.settings.householdDisconnectedToast);
    } finally {
      setHouseholdBusy(false);
    }
  };

  const handleReset = () => {
    clearPreferences();
    setPrefs(DEFAULT_PREFERENCES);
    setShowResetConfirm(false);
    toast.success(t.settings.kitchenMemoryResetToast);
  };

  const handleExportData = () => {
    try {
      const jsonString = exportAllUserData();
      const blob = new Blob([jsonString], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `moodbite_cooking_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(t.settings.dataExportedToast);
    } catch {
      toast.error(t.settings.dataExportFailedToast);
    }
  };

  const handleEraseAll = () => {
    void leaveHousehold();
    setHouseholdConn(null);
    void LocalRepository.clearAllData();
    eraseAllUserData();
    setPrefs(DEFAULT_PREFERENCES);
    setShowEraseConfirm(false);
    toast.success(t.settings.allDataErasedToast);
  };

  const topIngredients = Object.entries(prefs.ingredientFrequency)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => ti(name));

  const topVibe =
    Object.entries(prefs.vibeAffinity).sort((a, b) => b[1] - a[1])[0]?.[0] || t.settings.noneYet;
  const topCategory =
    Object.entries(prefs.categoryAffinity).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    t.settings.noneYet;
  const topCuisine =
    Object.entries(prefs.cuisineAffinity || {})
      .filter(([, score]) => score > 0)
      .sort((a, b) => b[1] - a[1])[0]?.[0] || t.settings.noneYet;
  const topArchetype =
    Object.entries(prefs.archetypeAffinity || {})
      .filter(([, score]) => score > 0)
      .sort((a, b) => b[1] - a[1])[0]?.[0] || t.settings.noneYet;

  const handleLanguageSelect = (nextLang: AppLanguage) => {
    void triggerLightHaptic();
    setLang(nextLang);
    handleSave({ ...prefs, language: nextLang });
  };

  const voiceEngineShort =
    voiceSettings.engine === "studio"
      ? t.voice.engineStudio.split(" ")[0]
      : t.voice.engineDevice.split(" ")[0];
  const voiceSummary = `${voiceEngineShort} · ${voiceSettings.rate.toFixed(2)}x`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.settings.title}
      className="absolute inset-0 z-50 flex flex-col bg-background overflow-hidden animate-in fade-in duration-150"
    >
      <div className="flex h-full w-full flex-col bg-background overflow-hidden">
        {/* Sticky Editorial Header */}
        <header className="shrink-0 border-b border-border/60 bg-background/90 backdrop-blur-xl z-20 pt-[max(0.875rem,env(safe-area-inset-top))]">
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 pb-3.5">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary/80 border border-border/60 text-muted-foreground hover:text-foreground hover:bg-secondary active-press transition cursor-pointer"
              aria-label={t.common.back}
            >
              <ChevronLeft size={20} />
            </button>
            <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-foreground truncate px-2">
              {t.settings.title}
            </h2>
            <div className="w-9 shrink-0" />
          </div>
        </header>

        {/* Centered Scrollable Column */}
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 pt-5 pb-[max(3rem,env(safe-area-inset-bottom))] space-y-6">
            <LanguageSection lang={lang} onLanguageSelect={handleLanguageSelect} />

            <SettingsSection title={t.settings.displayAndSound} icon={<Monitor size={16} />}>
              <DisplayAppearanceControls prefs={prefs} onThemeChange={handleThemeChange} />
              <VoiceAndAudioControls
                prefs={prefs}
                sensoryCuesEnabled={sensoryCuesEnabled}
                onToggleHaptics={toggleHaptics}
                onToggleSensoryCues={toggleSensoryCues}
                onSave={handleSave}
                onOpenVoiceSettings={() => setShowVoiceSettings(true)}
                voiceSummary={voiceSummary}
              />
              <MeasurementAndCurrencyControls prefs={prefs} onSave={handleSave} />
            </SettingsSection>

            <DietaryPreferencesSection
              prefs={prefs}
              newCustomBlock={newCustomBlock}
              onNewCustomBlockChange={setNewCustomBlock}
              onSave={handleSave}
              onAddCustomBlock={addCustomBlock}
              onRemoveCustomBlock={removeCustomBlock}
            />

            <PantryMemorySection
              prefs={prefs}
              newStaple={newStaple}
              newDisliked={newDisliked}
              topIngredients={topIngredients}
              topVibe={topVibe}
              topCategory={topCategory}
              topCuisine={topCuisine}
              topArchetype={topArchetype}
              onNewStapleChange={setNewStaple}
              onNewDislikedChange={setNewDisliked}
              onToggleMemory={toggleMemory}
              onAddStaple={addStaple}
              onRemoveStaple={removeStaple}
              onAddDisliked={addDislikedIngredient}
              onRemoveDisliked={removeDislikedIngredient}
              onRequestReset={() => setShowResetConfirm(true)}
            />

            <HouseholdSyncSection
              householdConn={householdConn}
              joinCodeInput={joinCodeInput}
              householdBusy={householdBusy}
              onJoinCodeChange={setJoinCodeInput}
              onCreateHousehold={handleCreateHousehold}
              onJoinHousehold={handleJoinHousehold}
              onLeaveHousehold={handleLeaveHousehold}
            />

            <AiProviderSection />

            <PrivacyAndAboutSection
              debugInfo={debugInfo}
              onExportData={handleExportData}
              onRequestEraseAll={() => setShowEraseConfirm(true)}
              onOpenPrivacy={() => setActiveLegalDoc("privacy")}
              onOpenTerms={() => setActiveLegalDoc("terms")}
              onCopyDebugInfo={() => {
                void handleCopyDebugInfo();
              }}
            />
          </div>
        </div>

        {/* Reset Kitchen Memory Confirmation Modal */}
        {showResetConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.settings.resetConfirmTitle}
            onClick={() => setShowResetConfirm(false)}
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <RotateCcw size={18} />
                </span>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-foreground">
                    {t.settings.resetConfirmTitle}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {t.settings.resetConfirmBody}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="flex-1 h-10 rounded-xl border border-border/80 bg-secondary/70 text-xs font-semibold text-secondary-foreground hover:bg-secondary transition cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex-1 h-10 rounded-xl bg-primary text-xs font-semibold text-primary-foreground hover:opacity-90 transition cursor-pointer"
                >
                  {t.settings.resetMemoryBtn}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Erase All Confirmation Modal */}
        {showEraseConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.settings.eraseConfirmTitle}
            onClick={() => setShowEraseConfirm(false)}
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                  <Trash2 size={18} />
                </span>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-destructive">
                    {t.settings.eraseConfirmTitle}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {t.settings.eraseConfirmBody}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowEraseConfirm(false)}
                  className="flex-1 h-10 rounded-xl border border-border/80 bg-secondary/70 text-xs font-semibold text-secondary-foreground hover:bg-secondary transition cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  onClick={handleEraseAll}
                  className="flex-1 h-10 rounded-xl bg-destructive text-xs font-semibold text-destructive-foreground hover:opacity-90 transition cursor-pointer"
                >
                  {t.settings.eraseEverythingBtn}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Legal Document Viewer Modal (Privacy Policy / Terms of Service) */}
        {activeLegalDoc && (
          <LegalDocumentModal doc={activeLegalDoc} onClose={() => setActiveLegalDoc(null)} />
        )}

        {/* Kitchen Voice & Narration Settings Dialog */}
        <VoiceSettingsDialog
          isOpen={showVoiceSettings}
          onClose={() => setShowVoiceSettings(false)}
          onSettingsChange={setVoiceSettings}
          onUnhideSensory={() => setSensoryCuesEnabled(true)}
        />
      </div>
    </div>
  );
}
