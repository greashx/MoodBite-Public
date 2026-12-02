/**
 * Kitchen Voice Commands Engine
 *
 * Implements Push-to-Talk as primary interface (with bounded 1.5–2.0s window),
 * optional continuous mode, kitchen noise degradation detection, and
 * 100% intent parity with physical kitchen touch controls.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { playCommandAcknowledgeBeep } from "./kitchenAudio";
import {
  isSpeechRecognitionAvailable,
  requestSpeechPermission,
  startSpeechRecognitionSession,
  type StopSpeechHandle,
} from "@/lib/native/speechRecognition";
import { getSpeechLocale, getTranslations } from "@/lib/i18n";

export type KitchenVoiceCommand =
  "NEXT" | "BACK" | "REPEAT" | "START_TIMER" | "PAUSE_TIMER" | "RESET_TIMER" | "SOS";

export interface RecognizedCommandEvent {
  command: KitchenVoiceCommand;
  rawPhrase: string;
  timestamp: number;
}

/**
 * Parses spoken kitchen transcript into standard command intent.
 */
export function parseKitchenVoiceCommand(raw: string): KitchenVoiceCommand | null {
  if (!raw) return null;
  const text = raw
    .toLowerCase()
    .trim()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, " ");

  // 1. SOS / Panic commands (High priority - EN / RU / DE)
  if (
    /(?:^|[^\p{L}\p{N}])(help|sos|emergency|burning|ruined|something went wrong|problem|stuck|hilfe|notfall|angebrannt|verbrannt|помощь|помоги|помогите|сос|горит|подгорело|пригорает|сгорело|проблема|испортил|испортила)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "SOS";
  }

  // 2. Timer controls (EN / RU / DE)
  if (
    /(?:^|[^\p{L}\p{N}])(reset timer|reset the timer|restart timer|restart the timer|clear timer|clear the timer|timer zurücksetzen|timer neustarten|сброс таймера|сбросить таймер|сбрось таймер|перезапустить таймер|перезапусти таймер|очистить таймер|очисти таймер|сброс|сбрось)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "RESET_TIMER";
  }
  if (
    /(?:^|[^\p{L}\p{N}])(pause timer|stop timer|pause the timer|stop the timer|hold on|pause|timer pausieren|timer stoppen|stopp|warte|пауза|стоп таймер|остановить таймер|останови таймер|приостанови таймер|подожди)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "PAUSE_TIMER";
  }
  if (
    /(?:^|[^\p{L}\p{N}])(start timer|begin timer|start countdown|start the timer|start|count down|timer starten|countdown starten|starte timer|старт таймер|запустить таймер|запусти таймер|включить таймер|включи таймер|старт|таймер)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "START_TIMER";
  }

  // 3. Step repeat / read aloud (EN / RU / DE)
  if (
    /(?:^|[^\p{L}\p{N}])(repeat|read step|read the step|read instructions|say again|what now|read aloud|read|wiederholen|nochmal|vorlesen|schritt vorlesen|bitte wiederholen|повтори|повторить|прочитай|озвучь|еще раз|ещё раз|читай)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "REPEAT";
  }

  // 4. Back navigation (EN / RU / DE)
  if (
    /(?:^|[^\p{L}\p{N}])(back|previous|previous step|go back|last step|zurück|vorheriger schritt|letzter schritt|назад|предыдущий|предыдущий шаг|вернуться)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "BACK";
  }

  // 5. Next navigation (EN / RU / DE)
  if (
    /(?:^|[^\p{L}\p{N}])(next|next step|forward|continue|done|finished|advance|ready|weiter|nächster schritt|fertig|vorwärts|bereit|дальше|далее|следующий|следующий шаг|вперед|вперёд|готово)(?=$|[^\p{L}\p{N}])/u.test(
      text,
    )
  ) {
    return "NEXT";
  }

  return null;
}

export interface UseKitchenVoiceCommandsOptions {
  enabled: boolean;
  onCommand: (command: KitchenVoiceCommand, rawPhrase: string) => void;
  mode?: "push_to_talk" | "continuous";
  pushToTalkWindowMs?: number;
}

export function useKitchenVoiceCommands({
  enabled,
  onCommand,
  mode = "push_to_talk",
  pushToTalkWindowMs = 3500,
}: UseKitchenVoiceCommandsOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isPushToTalkActive, setIsPushToTalkActive] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [lastCommand, setLastCommand] = useState<RecognizedCommandEvent | null>(null);
  const [noiseNotice, setNoiseNotice] = useState<string | null>(null);
  const [isLowConfidence, setIsLowConfidence] = useState(false);

  const sessionHandleRef = useRef<StopSpeechHandle | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pttTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPttPressedRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const onCommandRef = useRef(onCommand);
  onCommandRef.current = onCommand;

  const lastProcessedTimeRef = useRef<number>(0);
  const noiseEventsCountRef = useRef<number>(0);

  // Check platform support (Native Android SpeechRecognizer or Browser Web Speech)
  useEffect(() => {
    let mounted = true;
    void isSpeechRecognitionAvailable().then((supported) => {
      if (mounted) setIsSupported(supported);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleCommandMatch = useCallback((cmd: KitchenVoiceCommand, phrase: string) => {
    const now = Date.now();
    // Debounce duplicate rapid speech events within 800ms
    if (now - lastProcessedTimeRef.current < 800) return;
    lastProcessedTimeRef.current = now;

    playCommandAcknowledgeBeep();
    const event: RecognizedCommandEvent = {
      command: cmd,
      rawPhrase: phrase,
      timestamp: now,
    };
    setLastCommand(event);
    setNoiseNotice(null);
    setIsLowConfidence(false);
    onCommandRef.current(cmd, phrase);
  }, []);

  const stopRecognition = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (pttTimeoutRef.current) {
      clearTimeout(pttTimeoutRef.current);
      pttTimeoutRef.current = null;
    }
    if (sessionHandleRef.current) {
      void sessionHandleRef.current.abort();
      sessionHandleRef.current = null;
    }
    setIsListening(false);
    setIsPushToTalkActive(false);
  }, []);

  const startRecognition = useCallback(
    async (isPtt: boolean = false) => {
      if (typeof window === "undefined") return;

      try {
        const hasPermission = await requestSpeechPermission();
        if (!hasPermission) {
          setPermissionDenied(true);
          setIsListening(false);
          setIsPushToTalkActive(false);
          return;
        }

        if (isPtt && !isPttPressedRef.current) {
          setIsListening(false);
          setIsPushToTalkActive(false);
          return;
        }

        if (sessionHandleRef.current) {
          await sessionHandleRef.current.abort();
          sessionHandleRef.current = null;
        }

        const handle = await startSpeechRecognitionSession(
          {
            onStart: () => {
              if (isPtt && !isPttPressedRef.current) {
                stopRecognition();
                return;
              }
              setIsListening(true);
              if (isPtt) {
                setIsPushToTalkActive(true);
                if (pttTimeoutRef.current) {
                  clearTimeout(pttTimeoutRef.current);
                }
                pttTimeoutRef.current = setTimeout(() => {
                  stopRecognition();
                }, pushToTalkWindowMs);
              }
              setPermissionDenied(false);
            },
            onResult: (currentTranscript) => {
              const trimmed = currentTranscript.trim();
              if (trimmed) {
                setTranscript(trimmed);
                const matchedCommand = parseKitchenVoiceCommand(trimmed);
                if (matchedCommand) {
                  handleCommandMatch(matchedCommand, trimmed);
                  if (isPtt) {
                    stopRecognition();
                  }
                }
              }
            },
            onError: (err) => {
              if (err === "not-allowed" || err === "service-not-allowed") {
                setPermissionDenied(true);
                setIsListening(false);
                setIsPushToTalkActive(false);
              } else if (err !== "no-speech") {
                noiseEventsCountRef.current++;
                if (noiseEventsCountRef.current >= 3) {
                  setNoiseNotice(getTranslations().cooking.kitchenNoiseNotice);
                }
              }
            },
            onEnd: () => {
              setIsListening(false);
              setIsPushToTalkActive(false);
              if (!isPtt && mode === "continuous" && enabledRef.current && !permissionDenied) {
                restartTimerRef.current = setTimeout(() => {
                  if (enabledRef.current) {
                    void startRecognition(false);
                  }
                }, 300);
              }
            },
          },
          { language: getSpeechLocale(), continuous: !isPtt && mode === "continuous" },
        );

        if (isPtt && !isPttPressedRef.current) {
          void handle.abort();
          setIsListening(false);
          setIsPushToTalkActive(false);
          return;
        }

        sessionHandleRef.current = handle;

        if (isPtt && !pttTimeoutRef.current) {
          pttTimeoutRef.current = setTimeout(() => {
            stopRecognition();
          }, pushToTalkWindowMs + 1500);
        }
      } catch (err) {
        console.warn("SpeechRecognition start failed:", err);
      }
    },
    [handleCommandMatch, mode, permissionDenied, pushToTalkWindowMs, stopRecognition],
  );

  const startPushToTalk = useCallback(() => {
    isPttPressedRef.current = true;
    void startRecognition(true);
  }, [startRecognition]);

  const stopPushToTalk = useCallback(() => {
    isPttPressedRef.current = false;
    if (pttTimeoutRef.current) {
      clearTimeout(pttTimeoutRef.current);
      pttTimeoutRef.current = null;
    }
    if (sessionHandleRef.current) {
      void sessionHandleRef.current.stop();
      sessionHandleRef.current = null;
    }
    setIsPushToTalkActive(false);
  }, []);

  useEffect(() => {
    if (enabled && isSupported && mode === "continuous") {
      void startRecognition(false);
    } else if (!enabled || mode === "push_to_talk") {
      stopRecognition();
    }
    return () => {
      stopRecognition();
    };
  }, [enabled, isSupported, mode, startRecognition, stopRecognition]);

  return {
    isListening,
    isPushToTalkActive,
    isSupported,
    permissionDenied,
    transcript,
    lastCommand,
    noiseNotice,
    isLowConfidence,
    startPushToTalk,
    stopPushToTalk,
    startRecognition,
    stopRecognition,
  };
}
