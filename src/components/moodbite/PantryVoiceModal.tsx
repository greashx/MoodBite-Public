import React, { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, X, Sparkles, Loader2, Volume2, ArrowRight } from "lucide-react";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";
import { useTranslation, getSpeechLocale } from "@/lib/i18n";
import {
  isSpeechRecognitionAvailable,
  requestSpeechPermission,
  startSpeechRecognitionSession,
  type StopSpeechHandle,
} from "@/lib/native/speechRecognition";
import {
  parseVoiceTranscriptLocally,
  parseVoiceTranscriptWithAI,
  type IntakeItemReview,
} from "@/services/pantryIntakeService";

interface PantryVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTranscriptParsed: (items: IntakeItemReview[]) => void;
}

export function PantryVoiceModal({ isOpen, onClose, onTranscriptParsed }: PantryVoiceModalProps) {
  const { t, lang } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sessionHandleRef = useRef<StopSpeechHandle | null>(null);
  const voiceLocaleRef = useRef({ t, lang });
  voiceLocaleRef.current = { t, lang };

  const startListeningSession = useCallback(async () => {
    const isAvail = await isSpeechRecognitionAvailable();
    if (!isAvail) {
      setErrorMessage(voiceLocaleRef.current.t.voice.notSupported);
      return;
    }

    const hasPermission = await requestSpeechPermission();
    if (!hasPermission) {
      setErrorMessage(voiceLocaleRef.current.t.voice.micPermissionDenied);
      return;
    }

    setErrorMessage(null);
    if (sessionHandleRef.current) {
      await sessionHandleRef.current.stop();
      sessionHandleRef.current = null;
    }

    const handle = await startSpeechRecognitionSession(
      {
        onStart: () => {
          setIsListening(true);
          setErrorMessage(null);
        },
        onResult: (text) => {
          setTranscript(text);
        },
        onError: (err) => {
          if (err === "not-allowed") {
            setErrorMessage(voiceLocaleRef.current.t.voice.micPermissionDenied);
          } else if (err !== "no-speech") {
            setErrorMessage(`${voiceLocaleRef.current.t.voice.micErrorPrefix} ${err}`);
          }
          setIsListening(false);
        },
        onEnd: () => {
          setIsListening(false);
        },
      },
      {
        language: getSpeechLocale(voiceLocaleRef.current.lang),
        continuous: true,
        prompt: voiceLocaleRef.current.t.voice.speakIngredientsPrompt,
      },
    );

    sessionHandleRef.current = handle;
    triggerLightHaptic();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setTranscript("");
    setErrorMessage(null);
    void startListeningSession();

    return () => {
      if (sessionHandleRef.current) {
        void sessionHandleRef.current.stop();
        sessionHandleRef.current = null;
      }
    };
  }, [isOpen, startListeningSession]);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isProcessing, onClose]);

  if (!isOpen) return null;

  const toggleListening = async () => {
    triggerLightHaptic();
    if (isListening && sessionHandleRef.current) {
      await sessionHandleRef.current.stop();
      sessionHandleRef.current = null;
      setIsListening(false);
    } else {
      await startListeningSession();
    }
  };

  const handleFinishAndParse = async () => {
    triggerMediumHaptic();
    if (sessionHandleRef.current) {
      await sessionHandleRef.current.stop();
      sessionHandleRef.current = null;
    }

    const cleanText = transcript.trim();
    if (!cleanText) {
      onClose();
      return;
    }

    setIsProcessing(true);
    try {
      // First try local fast parse
      const localParsed = parseVoiceTranscriptLocally(cleanText);
      if (localParsed.length >= 2) {
        onTranscriptParsed(localParsed);
        return;
      }

      // If ambiguous, fall back to AI semantic extraction
      const aiParsed = await parseVoiceTranscriptWithAI(cleanText);
      onTranscriptParsed(aiParsed.length > 0 ? aiParsed : localParsed);
    } catch {
      const fallback = parseVoiceTranscriptLocally(cleanText);
      onTranscriptParsed(fallback);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.voice.modalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl text-center animate-in zoom-in-95 duration-200">
        {/* Header Close */}
        <div className="flex justify-between items-center pb-2">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {isListening ? t.voice.listening : t.common.close}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-muted-foreground hover:text-foreground"
            aria-label={t.common.close}
          >
            <X size={18} />
          </button>
        </div>

        {/* Pulsing Visualizer */}
        <div className="my-6 flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={toggleListening}
            className={`relative flex h-24 w-24 items-center justify-center rounded-full transition-all shadow-lg active:scale-95 ${
              isListening
                ? "bg-primary text-primary-foreground ring-8 ring-primary/20 animate-pulse"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
            aria-label={isListening ? t.voice.stopAndReview : t.voice.tapToSpeak}
          >
            {isListening ? (
              <Mic className="h-10 w-10 animate-bounce" />
            ) : (
              <MicOff className="h-10 w-10" />
            )}
          </button>
          <span className="text-xs font-medium text-muted-foreground mt-3">
            {isListening ? t.voice.speakIngredientsPrompt : t.voice.tapToSpeak}
          </span>
        </div>

        {/* Transcript Preview Box */}
        <div className="min-h-20 max-h-32 overflow-y-auto rounded-2xl bg-muted/40 border border-border/60 p-3.5 text-left text-xs leading-relaxed">
          {transcript ? (
            <p className="text-foreground font-medium">"{transcript}"</p>
          ) : (
            <p className="text-muted-foreground italic">{t.wizard.voiceDumpSample}</p>
          )}
        </div>

        {errorMessage && (
          <div className="mt-3 text-[11px] text-destructive bg-destructive/10 rounded-xl p-3 font-medium flex flex-col gap-2">
            <span>{errorMessage}</span>
            {errorMessage.includes(t.voice.micPermissionDenied) && (
              <button
                type="button"
                onClick={toggleListening}
                className="self-start px-3 py-1 rounded-lg bg-destructive text-destructive-foreground font-semibold text-xs hover:opacity-90 transition-opacity"
              >
                {t.voice.grantPermissionRetry}
              </button>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-border py-3 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={handleFinishAndParse}
            disabled={!transcript.trim() || isProcessing}
            className="flex-2 inline-flex items-center justify-center gap-2 rounded-2xl bg-primary py-3 text-xs font-bold text-primary-foreground shadow-md transition-all hover:bg-primary/90 active:scale-95 disabled:opacity-50"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.common.loading}</span>
              </>
            ) : (
              <>
                <span>{t.voice.stopAndReview}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
