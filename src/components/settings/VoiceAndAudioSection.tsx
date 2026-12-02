import React from "react";
import { Bell, Headphones, Sparkles, Vibrate } from "lucide-react";
import type { UserPreferences } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";
import { SettingsActionRow, SettingsRow, SettingsSwitch } from "./SettingsPrimitives";
import { getSwitchThumbClasses, getSwitchTrackClasses } from "./switchStyles";

interface VoiceAndAudioSectionProps {
  prefs: UserPreferences;
  sensoryCuesEnabled: boolean;
  onToggleHaptics: () => void;
  onToggleSensoryCues: () => void;
  onSave: (nextPrefs: UserPreferences) => void;
  onOpenVoiceSettings?: () => void;
  voiceSummary?: string;
}

export function VoiceAndAudioControls({
  prefs,
  sensoryCuesEnabled,
  onToggleHaptics,
  onToggleSensoryCues,
  onSave,
  onOpenVoiceSettings,
  voiceSummary,
}: VoiceAndAudioSectionProps) {
  const { t } = useTranslation();

  return (
    <>
      {onOpenVoiceSettings && (
        <SettingsActionRow
          icon={<Headphones size={15} />}
          title={t.voice.voiceSettingsTitle}
          description={t.voice.voiceSettingsDesc}
          onClick={onOpenVoiceSettings}
          trailing={
            voiceSummary ? (
              <span className="rounded-lg bg-muted/80 border border-border/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {voiceSummary}
              </span>
            ) : undefined
          }
        />
      )}

      {/* Haptic Feedback Switch */}
      <SettingsRow
        icon={<Vibrate size={15} />}
        title={t.settings.tactileHaptics}
        description={t.settings.tactileHapticsDesc}
        control={
          <SettingsSwitch
            checked={prefs.hapticsEnabled}
            onToggle={onToggleHaptics}
            ariaLabel={t.settings.tactileHaptics}
          />
        }
      />

      {/* Sensory Doneness Cues Switch */}
      <div className="px-4 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            <Sparkles size={15} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm font-medium text-foreground leading-snug">
              {t.settings.sensoryCues}
            </h4>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t.settings.sensoryCuesDesc}
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={sensoryCuesEnabled}
          aria-label={t.settings.sensoryCues}
          onClick={onToggleSensoryCues}
          className={getSwitchTrackClasses(sensoryCuesEnabled)}
        >
          <span aria-hidden="true" className={getSwitchThumbClasses(sensoryCuesEnabled)} />
        </button>
      </div>

      {/* 5:30 PM Peak-Freshness Nudges Switch */}
      <SettingsRow
        icon={<Bell size={15} />}
        title={t.settings.decayNudgesLabel}
        description={t.settings.decayNudgesDesc}
        control={
          <SettingsSwitch
            checked={prefs.decayNudgesEnabled !== false}
            onToggle={() =>
              onSave({ ...prefs, decayNudgesEnabled: prefs.decayNudgesEnabled === false })
            }
            ariaLabel={t.settings.decayNudgesLabel}
          />
        }
      />
    </>
  );
}
