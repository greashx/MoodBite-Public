import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { Clock, Mic } from "lucide-react";
import { toast } from "sonner";
import { getTranslations } from "@/lib/i18n";
import type { CookingStep, DishConcept, TierData, TierId } from "@/lib/moodbite/types";
import { getVoiceSettings, speakStep, stopSpeaking } from "@/lib/moodbite/kitchenSpeech";
import { useKitchenVoiceCommands } from "@/lib/moodbite/useKitchenVoiceCommands";
import { requestMicrophonePermission } from "@/lib/moodbite/microphonePermissions";
import { primeAudioContext } from "@/lib/moodbite/kitchenAudio";
import { highlightStepInstruction, stripMarkdown } from "@/lib/moodbite/formatText";
import { useScreenWakeLock } from "@/lib/native/wakeLock";
import { useHardwareBackButton } from "@/lib/native/backButton";
import {
  clearLiveCookNotification,
  subscribeToLockScreenKitchenActions,
  syncLiveCookNotification,
} from "@/lib/native/liveCookNotification";
import { calculateWallClockRemaining } from "@/components/moodbite/cookingModeHelpers";

export interface UseCookingVoiceAndHardwareOptions {
  dish?: DishConcept | null | undefined;
  activeTierData: TierData;
  steps: CookingStep[];
  step: CookingStep;
  stepIndex: number;
  totalSteps: number;
  cleanInstructionText: string;
  remaining: number;
  running: boolean;
  remainingRef: React.MutableRefObject<number>;
  targetEndTimeRef: React.MutableRefObject<number | null>;
  applyTimerSnapshot: (
    seconds: number,
    shouldRun: boolean,
    explicitTargetEndMs?: number | null,
  ) => void;
  persistSessionTimers: (currentRemaining: number, isRunning: boolean, stepIdx?: number) => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenSos: () => void;
  onTriggerBurningSymptom: () => void;
  modalState: {
    pendingTierSwitch: TierId | null;
    isReconstructing: boolean;
    setPendingTierSwitch: (t: TierId | null) => void;
    sosDrawerOpen: boolean;
    setSosDrawerOpen: (v: boolean) => void;
    pantryOpen: boolean;
    setPantryOpen: (v: boolean) => void;
    voiceSettingsOpen: boolean;
    setVoiceSettingsOpen: (v: boolean) => void;
    tierSelectorOpen: boolean;
    setTierSelectorOpen: (v: boolean) => void;
    showExitConfirm: boolean;
    setShowExitConfirm: (v: boolean) => void;
  };
}

/**
 * Coordinates hands-free TTS narration, 400ms echo-debounce mic suspension,
 * push-to-talk/continuous voice commands, Android hardware back-button guards,
 * screen wake lock, and lock-screen live cook notifications.
 */
export function useCookingVoiceAndHardware({
  dish,
  activeTierData,
  steps,
  step,
  stepIndex,
  totalSteps,
  cleanInstructionText,
  remaining,
  running,
  remainingRef,
  targetEndTimeRef,
  applyTimerSnapshot,
  persistSessionTimers,
  onPrev,
  onNext,
  onOpenSos,
  onTriggerBurningSymptom,
  modalState,
}: UseCookingVoiceAndHardwareOptions) {
  const [handsFreeEnabled, setHandsFreeEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isEchoDebouncing, setIsEchoDebouncing] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [activeSpeechEngine, setActiveSpeechEngine] = useState<"studio" | "device">(
    () => getVoiceSettings().engine,
  );

  const echoDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasSpeakingRef = useRef(false);

  // Keep screen awake while cooking
  useScreenWakeLock(true);

  const {
    pendingTierSwitch,
    isReconstructing,
    setPendingTierSwitch,
    sosDrawerOpen,
    setSosDrawerOpen,
    pantryOpen,
    setPantryOpen,
    voiceSettingsOpen,
    setVoiceSettingsOpen,
    tierSelectorOpen,
    setTierSelectorOpen,
    showExitConfirm,
    setShowExitConfirm,
  } = modalState;

  useHardwareBackButton(
    () => {
      if (!isReconstructing) {
        setPendingTierSwitch(null);
        return true;
      }
      return false;
    },
    Boolean(pendingTierSwitch),
    30,
  );

  useHardwareBackButton(
    () => {
      setSosDrawerOpen(false);
      return true;
    },
    sosDrawerOpen,
    28,
  );

  useHardwareBackButton(
    () => {
      setPantryOpen(false);
      return true;
    },
    pantryOpen,
    25,
  );

  useHardwareBackButton(
    () => {
      setVoiceSettingsOpen(false);
      return true;
    },
    voiceSettingsOpen,
    27,
  );

  useHardwareBackButton(
    () => {
      setTierSelectorOpen(false);
      return true;
    },
    tierSelectorOpen,
    29,
  );

  useHardwareBackButton(
    () => {
      setShowExitConfirm(false);
      return true;
    },
    showExitConfirm,
    26,
  );

  useHardwareBackButton(
    () => {
      setShowExitConfirm(true);
      return true;
    },
    !pendingTierSwitch &&
      !pantryOpen &&
      !sosDrawerOpen &&
      !tierSelectorOpen &&
      !showExitConfirm &&
      !voiceSettingsOpen,
    10,
  );

  const speakCurrentStep = useCallback(() => {
    if (!step) return;
    setIsSpeaking(true);
    speakStep(step, stepIndex, totalSteps, () => setIsSpeaking(false), {
      nextStep: steps[stepIndex + 1],
      nextStepIndex: stepIndex + 1,
      totalSteps,
      onStart: (engine) => setActiveSpeechEngine(engine),
      onEnd: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false),
    });
  }, [step, stepIndex, totalSteps, steps]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      const t = getTranslations();
      if (next) {
        stopSpeaking();
        setIsSpeaking(false);
        toast.info(t.cooking.narrationMutedToast);
      } else {
        toast.info(t.cooking.narrationUnmutedToast);
      }
      return next;
    });
  }, []);

  const toggleHandsFree = useCallback(async () => {
    primeAudioContext();
    const t = getTranslations();
    if (!handsFreeEnabled) {
      const granted = await requestMicrophonePermission();
      if (!granted) {
        toast.error(t.cooking.micAccessNeededTitle, {
          description: t.cooking.micAccessNeededDesc,
        });
        return;
      }
      setHandsFreeEnabled(true);
      toast.info(t.cooking.handsFreeActivatedToast, {
        description: t.cooking.handsFreeCommandHintsDesc,
        icon: createElement(Mic, { className: "h-4 w-4" }),
      });
    } else {
      setHandsFreeEnabled(false);
      toast.info(t.cooking.handsFreeDeactivatedToast);
    }
  }, [handsFreeEnabled]);

  // Lock-Screen Foreground Service / Web MediaSession handlers
  const lockScreenHandlersRef = useRef({
    onPrev: () => {},
    onNext: () => {},
    onRepeat: () => {},
    onToggleTimer: () => {},
  });
  lockScreenHandlersRef.current = {
    onPrev,
    onNext,
    onRepeat: speakCurrentStep,
    onToggleTimer: () => {
      if (!running) {
        const dur = remaining > 0 ? remaining : (step?.timerSeconds ?? 60);
        if (dur > 0) {
          applyTimerSnapshot(dur, true);
          persistSessionTimers(dur, true);
        }
      } else {
        applyTimerSnapshot(remaining, false, null);
        persistSessionTimers(remaining, false);
      }
    },
  };

  useEffect(() => {
    const unsubscribe = subscribeToLockScreenKitchenActions((action) => {
      if (action === "PREV") lockScreenHandlersRef.current.onPrev();
      else if (action === "NEXT") lockScreenHandlersRef.current.onNext();
      else if (action === "REPEAT") lockScreenHandlersRef.current.onRepeat();
      else if (action === "TOGGLE_TIMER") lockScreenHandlersRef.current.onToggleTimer();
    });
    return () => {
      unsubscribe();
      void clearLiveCookNotification();
    };
  }, []);

  useEffect(() => {
    const currentRem =
      running && targetEndTimeRef.current
        ? calculateWallClockRemaining(targetEndTimeRef.current, Date.now())
        : remainingRef.current;
    void syncLiveCookNotification({
      dishTitle: stripMarkdown(dish?.title || activeTierData.title || "MoodBite Dinner"),
      stepNumber: stepIndex + 1,
      totalSteps,
      instruction: highlightStepInstruction(
        cleanInstructionText || step?.instruction || "",
        activeTierData.ingredients,
      ),
      remainingSeconds: currentRem,
      isRunning: running,
    });
  }, [
    dish?.title,
    activeTierData.title,
    activeTierData.ingredients,
    stepIndex,
    totalSteps,
    cleanInstructionText,
    step?.instruction,
    running,
    targetEndTimeRef,
    remainingRef,
  ]);

  // Step Voice Narration
  const hasStep = Boolean(step);
  const speakCurrentStepRef = useRef(speakCurrentStep);
  speakCurrentStepRef.current = speakCurrentStep;

  useEffect(() => {
    if (handsFreeEnabled && !isMuted && hasStep) {
      speakCurrentStepRef.current();
    } else {
      stopSpeaking();
      setIsSpeaking(false);
    }
    return () => {
      stopSpeaking();
    };
  }, [stepIndex, handsFreeEnabled, isMuted, hasStep]);

  // 400ms Echo-Debounce Guard
  useEffect(() => {
    if (isSpeaking) {
      wasSpeakingRef.current = true;
      if (echoDebounceTimerRef.current) {
        clearTimeout(echoDebounceTimerRef.current);
        echoDebounceTimerRef.current = null;
      }
      setIsEchoDebouncing(false);
    } else if (wasSpeakingRef.current) {
      wasSpeakingRef.current = false;
      setIsEchoDebouncing(true);
      echoDebounceTimerRef.current = setTimeout(() => {
        setIsEchoDebouncing(false);
        echoDebounceTimerRef.current = null;
      }, 400);
    }
    return () => {
      if (echoDebounceTimerRef.current) {
        clearTimeout(echoDebounceTimerRef.current);
      }
    };
  }, [isSpeaking]);

  const isVoiceSuspended = isSpeaking || isEchoDebouncing;

  const {
    isPushToTalkActive,
    isSupported: voiceSupported,
    permissionDenied,
    transcript,
    lastCommand,
    noiseNotice,
    startPushToTalk,
    stopPushToTalk,
  } = useKitchenVoiceCommands({
    enabled: handsFreeEnabled ? !isVoiceSuspended : true,
    mode: handsFreeEnabled ? "continuous" : "push_to_talk",
    onCommand: (cmd) => {
      const t = getTranslations();
      if (cmd === "NEXT") {
        onNext();
      } else if (cmd === "BACK") {
        onPrev();
      } else if (cmd === "REPEAT") {
        speakCurrentStep();
      } else if (cmd === "START_TIMER") {
        const timerDuration = remaining > 0 ? remaining : (step?.timerSeconds ?? 0);
        if (timerDuration > 0) {
          applyTimerSnapshot(timerDuration, true);
          persistSessionTimers(timerDuration, true);
          toast.success(t.cooking.timerStartedToast, {
            icon: createElement(Clock, { className: "h-4 w-4" }),
          });
        }
      } else if (cmd === "PAUSE_TIMER") {
        applyTimerSnapshot(remaining, false, null);
        persistSessionTimers(remaining, false);
        toast.info(t.cooking.timerPausedToast);
      } else if (cmd === "RESET_TIMER") {
        const resetSec = step?.timerSeconds ?? 0;
        applyTimerSnapshot(resetSec, false, null);
        persistSessionTimers(resetSec, false);
        toast.info(t.cooking.timerResetToast);
      } else if (cmd === "SOS") {
        onOpenSos();
        onTriggerBurningSymptom();
        toast.error(t.cooking.openingSosToast);
      }
    },
  });

  useEffect(() => {
    if (permissionDenied && handsFreeEnabled) {
      const t = getTranslations();
      toast.error(t.cooking.micAccessNeededTitle, {
        description: t.cooking.micAccessNeededDesc,
      });
      setHandsFreeEnabled(false);
    }
  }, [permissionDenied, handsFreeEnabled]);

  return {
    handsFreeEnabled,
    isSpeaking,
    isEchoDebouncing,
    isMuted,
    activeSpeechEngine,
    setActiveSpeechEngine,
    isPushToTalkActive,
    voiceSupported,
    transcript,
    lastCommand,
    noiseNotice,
    startPushToTalk,
    stopPushToTalk,
    speakCurrentStep,
    toggleMute,
    toggleHandsFree,
  };
}
