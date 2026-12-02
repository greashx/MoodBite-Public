/**
 * Kitchen Audio Engine
 * Uses Web Audio API to synthesize crisp, loud, pleasant kitchen timer alarms
 * and command acknowledgement beeps without requiring external audio asset files.
 * Works 100% offline and handles browser autoplay restrictions gracefully.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;

  try {
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new AudioContextClass();
    }

    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }

    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Ensures AudioContext is primed and unlocked during a user gesture (tap/click).
 */
export function primeAudioContext(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
}

/**
 * Plays a pleasant acknowledgement beep (587Hz chime) when a voice command is recognized.
 */
export function playCommandAcknowledgeBeep(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.19);
  } catch (err) {
    console.warn("Unable to play command acknowledge beep:", err);
  }
}

/**
 * Plays a loud, clear, 3-burst melodic kitchen timer alarm (880Hz -> 1046Hz).
 * Repeats 3 distinct bursts so the cook clearly hears it over sizzling pans and kitchen noise.
 */
export function playTimerAlarmChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const bursts = [0, 0.35, 0.7]; // 3 chime bursts in seconds
    for (const offset of bursts) {
      const startTime = ctx.currentTime + offset;

      // Note 1: A5 (880Hz)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(880, startTime);
      gain1.gain.setValueAtTime(0.001, startTime);
      gain1.gain.linearRampToValueAtTime(0.25, startTime + 0.02);
      gain1.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(startTime);
      osc1.stop(startTime + 0.15);

      // Note 2: C6 (1046.5Hz) - bright resolution
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(1046.5, startTime + 0.12);
      gain2.gain.setValueAtTime(0.001, startTime + 0.12);
      gain2.gain.linearRampToValueAtTime(0.3, startTime + 0.14);
      gain2.gain.exponentialRampToValueAtTime(0.001, startTime + 0.28);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(startTime + 0.12);
      osc2.stop(startTime + 0.29);
    }
  } catch (err) {
    console.warn("Unable to play timer alarm chime:", err);
  }
}
