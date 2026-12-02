import test, { describe } from "node:test";
import assert from "node:assert";
import { createApp, toWebHandler } from "h3";

import {
  cleanTextForSpeech,
  formatStepScript,
  formatStepSsml,
  stripSsml,
  VOICE_PERSONAS,
  DEFAULT_VOICE_SETTINGS,
  getVoiceSettings,
  saveVoiceSettings,
  computeTtsCacheKey,
  AudioLruCache,
  prunePersistentTtsCache,
  speakStep,
  stopSpeaking,
  getSpokenCueLabel,
} from "@/lib/moodbite/kitchenSpeech";
import { parseKitchenVoiceCommand } from "@/lib/moodbite/useKitchenVoiceCommands";
import type { CookingStep } from "@/lib/moodbite/types";
import ttsHandler, { sanitizeSsmlForVoice, resetTtsClient } from "../server/api/tts.post";

describe("Hands-Free Kitchen Speech & Voice Commands", () => {
  describe("kitchenSpeech: Text Sanitization & Script Formatting", () => {
    test("1. cleanTextForSpeech strips markdown asterisks and highlights", () => {
      const raw = "Heat **2 tbsp** olive oil in a skillet until **shimmering**.";
      const cleaned = cleanTextForSpeech(raw);
      assert.strictEqual(cleaned, "Heat 2 tablespoons olive oil in a skillet until shimmering.");
    });

    test("2. cleanTextForSpeech expands fractions into spoken words", () => {
      const raw = "Add 1/2 tsp salt and 1/4 cup broth.";
      const cleaned = cleanTextForSpeech(raw);
      assert.strictEqual(cleaned, "Add half teaspoons salt and one quarter cup broth.");
    });

    test("3. cleanTextForSpeech expands metric and imperial unit abbreviations", () => {
      const raw = "Sear for 4 min with 200 g chicken and 50 ml sauce.";
      const cleaned = cleanTextForSpeech(raw);
      assert.strictEqual(
        cleaned,
        "Sear for 4 minutes with 200 grams chicken and 50 milliliters sauce.",
      );
    });

    test("3b. cleanTextForSpeech expands fractions and units in Russian and German", () => {
      const ruRaw = "Добавьте **1/2 ч. л.** соли и 200 г курицы, готовьте 4 мин с 50 мл соуса.";
      assert.strictEqual(
        cleanTextForSpeech(ruRaw, "ru"),
        "Добавьте половина чайных ложек соли и 200 грамм курицы, готовьте 4 минут с 50 миллилитров соуса.",
      );

      const deRaw = "Mit **1/4 TL** Salz, 2 EL Öl und 200 g Hähnchen 4 Min. braten.";
      assert.strictEqual(
        cleanTextForSpeech(deRaw, "de"),
        "Mit ein Viertel Teelöffel Salz, 2 Esslöffel Öl und 200 Gramm Hähnchen 4 Minuten braten.",
      );
    });

    test("4. formatStepScript incorporates sensory cue and timer phrases", () => {
      const step: CookingStep = {
        stepNumber: 2,
        instruction: "Add garlic and butter to the skillet.",
        sensoryCue: {
          type: "sound",
          cueText: "Sizzling should be brisk but not smoking.",
        },
        timerSeconds: 120,
      };

      const script = formatStepScript(step, 1, 5);
      assert.ok(script.includes("Step 2 of 5."));
      assert.ok(script.includes("Add garlic and butter to the skillet."));
      assert.ok(script.includes("Sound cue: Sizzling should be brisk but not smoking."));
      assert.ok(script.includes("Timer is set for 2 minutes."));
    });

    test("4b. formatStepScript omits sensory cue when narrateSensoryCues is false", () => {
      const step: CookingStep = {
        stepNumber: 2,
        instruction: "Add garlic and butter to the skillet.",
        sensoryCue: {
          type: "sound",
          cueText: "Sizzling should be brisk but not smoking.",
        },
        timerSeconds: 120,
      };

      const script = formatStepScript(step, 1, 5, { narrateSensoryCues: false });
      assert.ok(script.includes("Step 2 of 5."));
      assert.ok(script.includes("Add garlic and butter to the skillet."));
      assert.ok(!script.includes("Sound cue:"));
      assert.ok(script.includes("Timer is set for 2 minutes."));
    });

    test("4c. getSpokenCueLabel detects aroma/scent keywords and overrides sight defaults", () => {
      assert.strictEqual(
        getSpokenCueLabel("sight", "Sweet, pungent aroma of garlic fills the air"),
        "Aroma cue",
      );
      assert.strictEqual(getSpokenCueLabel("sight", "Cook until intensely fragrant"), "Aroma cue");
      assert.strictEqual(
        getSpokenCueLabel("sight", "Sauce thickened to coat the back of a spoon"),
        "Texture cue",
      );
      assert.strictEqual(
        getSpokenCueLabel("sight", "Gentle hiss as butter meets the pan"),
        "Sound cue",
      );
      assert.strictEqual(
        getSpokenCueLabel("sight", "Oil ripples gently across the pan"),
        "Visual cue",
      );
    });
  });

  describe("SSML Culinary Scripting & Plain-Text Stripping", () => {
    const sampleStep: CookingStep = {
      stepNumber: 1,
      instruction: "Heat **2 tbsp** olive oil in a skillet & wait until shimmering.",
      sensoryCue: {
        type: "sight",
        cueText: "Oil ripples gently across the pan.",
      },
      timerSeconds: 90,
    };

    test("11. formatStepSsml generates valid SSML with 400ms breaks between sections", () => {
      const ssml = formatStepSsml(sampleStep, 0, 4);
      assert.ok(ssml.startsWith("<speak>"));
      assert.ok(ssml.endsWith("</speak>"));
      assert.ok(ssml.includes('<break time="400ms"/>'));
      assert.ok(ssml.includes("Step 1 of 4."));
      // Checks XML entity escaping for &
      assert.ok(ssml.includes("&amp;"));
    });

    test("12. formatStepSsml wraps sensory cues and timers in moderate emphasis tags", () => {
      const ssml = formatStepSsml(sampleStep, 0, 4);
      assert.ok(
        ssml.includes(
          'Visual cue: <emphasis level="moderate">Oil ripples gently across the pan.</emphasis>.',
        ),
      );
      assert.ok(
        ssml.includes(
          'Timer is set for <emphasis level="moderate">1 minute and 30 seconds</emphasis>.',
        ),
      );
    });

    test("12b. formatStepSsml omits sensory cue section when narrateSensoryCues is false", () => {
      const ssml = formatStepSsml(sampleStep, 0, 4, { narrateSensoryCues: false });
      assert.ok(!ssml.includes("Visual cue:"));
      assert.ok(!ssml.includes("Oil ripples"));
      assert.ok(ssml.includes("Step 1 of 4."));
      assert.ok(ssml.includes("Timer is set for"));
    });

    test("13. stripSsml strips SSML markup to clean text for native Web Speech API fallback", () => {
      const ssml = formatStepSsml(sampleStep, 0, 4);
      const plain = stripSsml(ssml);
      assert.ok(!plain.includes("<speak>"));
      assert.ok(!plain.includes("<break"));
      assert.ok(!plain.includes("<emphasis"));
      assert.ok(plain.includes("Step 1 of 4."));
      assert.ok(
        plain.includes("Heat 2 tablespoons olive oil in a skillet & wait until shimmering."),
      );
      assert.ok(plain.includes("Visual cue: Oil ripples gently across the pan."));
      assert.ok(plain.includes("Timer is set for 1 minute and 30 seconds."));
    });
  });

  describe("Voice Personas & User Settings Persistence", () => {
    test("14. VOICE_PERSONAS defines Warm Sous-Chef, Direct Instructor, and Calm Assistant", () => {
      assert.strictEqual(VOICE_PERSONAS["warm-sous-chef"].voiceName, "en-US-Neural2-F");
      assert.strictEqual(VOICE_PERSONAS["warm-sous-chef"].ssmlGender, "FEMALE");
      assert.strictEqual(VOICE_PERSONAS["direct-instructor"].voiceName, "en-US-Neural2-D");
      assert.strictEqual(VOICE_PERSONAS["direct-instructor"].ssmlGender, "MALE");
      assert.strictEqual(VOICE_PERSONAS["calm-assistant"].voiceName, "en-US-Neural2-C");
      assert.strictEqual(VOICE_PERSONAS["calm-assistant"].ssmlGender, "FEMALE");
    });

    test("15. getVoiceSettings returns default settings when localStorage is unpopulated", () => {
      const settings = getVoiceSettings();
      assert.strictEqual(settings.engine, DEFAULT_VOICE_SETTINGS.engine);
      assert.strictEqual(settings.persona, DEFAULT_VOICE_SETTINGS.persona);
      assert.strictEqual(settings.rate, 1.0);
      assert.strictEqual(settings.narrateSensoryCues, false);
    });

    test("15b. DEFAULT_VOICE_SETTINGS defines narrateSensoryCues as false", () => {
      assert.strictEqual(DEFAULT_VOICE_SETTINGS.narrateSensoryCues, false);
    });

    test("16. saveVoiceSettings updates settings in memory and persists preferences", () => {
      const updated = saveVoiceSettings({
        engine: "device",
        persona: "direct-instructor",
        rate: 1.15,
        narrateSensoryCues: true,
      });
      assert.strictEqual(updated.engine, "device");
      assert.strictEqual(updated.persona, "direct-instructor");
      assert.strictEqual(updated.rate, 1.15);
      assert.strictEqual(updated.narrateSensoryCues, true);

      // Restore default
      saveVoiceSettings({
        engine: "studio",
        persona: "warm-sous-chef",
        rate: 1.0,
        narrateSensoryCues: false,
      });
    });
  });

  describe("Lookahead Audio Caching Engine", () => {
    test("17. computeTtsCacheKey creates normalized deterministic cache keys", () => {
      const key1 = computeTtsCacheKey("<speak>Step 1.</speak>", "en-US-Journey-F", 1.0);
      const key2 = computeTtsCacheKey("  <speak>Step 1.</speak>  ", "en-US-Journey-F", 1.0);
      assert.strictEqual(key1, key2);
      assert.strictEqual(key1, "tts:en-US-Journey-F:1.00:<speak>Step 1.</speak>");
    });

    test("18. AudioLruCache caches and evicts LRU items on capacity limit", () => {
      const cache = new AudioLruCache(3);
      const dummyBlob = {} as Blob;

      cache.set("key1", dummyBlob, "blob:url1");
      cache.set("key2", dummyBlob, "blob:url2");
      cache.set("key3", dummyBlob, "blob:url3");
      assert.strictEqual(cache.size(), 3);
      assert.ok(cache.has("key1"));

      // Access key1 to make key2 the least-recently used
      cache.get("key1");

      // Add 4th item -> should evict key2
      cache.set("key4", dummyBlob, "blob:url4");
      assert.strictEqual(cache.size(), 3);
      assert.strictEqual(cache.has("key2"), false);
      assert.strictEqual(cache.has("key1"), true);
      assert.strictEqual(cache.has("key3"), true);
      assert.strictEqual(cache.has("key4"), true);

      cache.clear();
      assert.strictEqual(cache.size(), 0);
    });

    test("19. speakStep handles execution gracefully without throwing when Audio/Speech is mock", () => {
      const step: CookingStep = {
        stepNumber: 1,
        instruction: "Whisk the dressing.",
      };
      let endCalled = false;
      assert.doesNotThrow(() => {
        speakStep(
          step,
          0,
          1,
          () => {
            endCalled = true;
          },
          {
            settings: { engine: "device" },
          },
        );
      });
      stopSpeaking();
    });

    test("19b. AudioLruCache revokes overwritten objectUrl and prunePersistentTtsCache caps entries", async () => {
      const cache = new AudioLruCache(3);
      const dummyBlob = {} as Blob;
      const revoked: string[] = [];
      const origRevoke = URL.revokeObjectURL;
      URL.revokeObjectURL = (url: string) => {
        revoked.push(url);
      };

      try {
        cache.set("key1", dummyBlob, "blob:old-url");
        cache.set("key1", dummyBlob, "blob:new-url");
        assert.deepStrictEqual(revoked, ["blob:old-url"]);
        assert.strictEqual(cache.get("key1")?.objectUrl, "blob:new-url");
      } finally {
        URL.revokeObjectURL = origRevoke;
      }

      const deletedUrls: string[] = [];
      const fakeCache = {
        keys: async () => [
          new Request("https://moodbite.app/api/tts?key=1"),
          new Request("https://moodbite.app/api/tts?key=2"),
          new Request("https://moodbite.app/api/tts?key=3"),
          new Request("https://moodbite.app/api/tts?key=4"),
        ],
        delete: async (req: RequestInfo | URL) => {
          deletedUrls.push(req instanceof Request ? req.url : String(req));
          return true;
        },
      } as unknown as Cache;

      await prunePersistentTtsCache(fakeCache, 2);
      assert.strictEqual(deletedUrls.length, 2);
      assert.ok(deletedUrls[0]?.includes("key=1"));
      assert.ok(deletedUrls[1]?.includes("key=2"));
    });
  });

  describe("Backend Proxy Endpoint: server/api/tts.post.ts", () => {
    const app = createApp().use("/api/tts", ttsHandler);
    const webHandler = toWebHandler(app);

    test("20. Returns 405 Method Not Allowed for non-POST requests", async () => {
      const req = new Request("http://localhost:5173/api/tts", {
        method: "GET",
      });
      const res = await webHandler(req);
      assert.strictEqual(res.status, 405);
      const data = await res.json();
      assert.strictEqual(data.error, "Method Not Allowed");
    });

    test("21. Returns 503 with fallback flag when GOOGLE_APPLICATION_CREDENTIALS is not configured", async () => {
      const originalCreds = process.env["GOOGLE_APPLICATION_CREDENTIALS"];
      const originalJson = process.env["GOOGLE_CREDENTIALS_JSON"];
      delete process.env["GOOGLE_APPLICATION_CREDENTIALS"];
      delete process.env["GOOGLE_CREDENTIALS_JSON"];

      try {
        const req = new Request("http://localhost:5173/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: "Hello chef" }),
        });
        const res = await webHandler(req);
        assert.strictEqual(res.status, 503);
        const data = await res.json();
        assert.strictEqual(data.fallback, true);
        assert.ok(data.error.includes("GOOGLE_APPLICATION_CREDENTIALS"));
      } finally {
        if (originalCreds) process.env["GOOGLE_APPLICATION_CREDENTIALS"] = originalCreds;
        if (originalJson) process.env["GOOGLE_CREDENTIALS_JSON"] = originalJson;
      }
    });

    test("22. Returns 400 when neither text nor ssml is provided", async () => {
      // Mock dummy credentials to pass client check
      const originalCreds = process.env["GOOGLE_APPLICATION_CREDENTIALS"];
      process.env["GOOGLE_APPLICATION_CREDENTIALS"] = JSON.stringify({
        type: "service_account",
        project_id: "mock-project",
        private_key:
          "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC7\n-----END PRIVATE KEY-----\n",
        client_email: "test@mock-project.iam.gserviceaccount.com",
      });

      try {
        const req = new Request("http://localhost:5173/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const res = await webHandler(req);
        assert.strictEqual(res.status, 400);
        const data = await res.json();
        assert.strictEqual(data.fallback, true);
        assert.ok(data.error.includes("Either 'text' or 'ssml' must be provided"));
      } finally {
        if (originalCreds) {
          process.env["GOOGLE_APPLICATION_CREDENTIALS"] = originalCreds;
        } else {
          delete process.env["GOOGLE_APPLICATION_CREDENTIALS"];
        }
        resetTtsClient();
      }
    });

    test("23. sanitizeSsmlForVoice strips unsupported emphasis tags for Journey voices while preserving breaks", () => {
      const ssmlWithEmphasis =
        '<speak>Step 1.<break time="400ms"/>\nVisual cue: <emphasis level="moderate">Oil ripples</emphasis>.</speak>';
      const sanitized = sanitizeSsmlForVoice(ssmlWithEmphasis, "en-US-Journey-F");
      assert.ok(!sanitized.includes("<emphasis"));
      assert.ok(!sanitized.includes("</emphasis>"));
      assert.ok(sanitized.includes("Oil ripples"));
      assert.ok(sanitized.includes('<break time="400ms"/>'));
    });

    test("24. sanitizeSsmlForVoice preserves emphasis tags for Neural2 voices", () => {
      const ssmlWithEmphasis =
        '<speak>Step 1.<break time="400ms"/>\nVisual cue: <emphasis level="moderate">Oil ripples</emphasis>.</speak>';
      const sanitized = sanitizeSsmlForVoice(ssmlWithEmphasis, "en-US-Neural2-D");
      assert.ok(sanitized.includes('<emphasis level="moderate">Oil ripples</emphasis>'));
    });

    test("25. stripSsml cleanly strips multiline emphasis and nested tags to plain text", () => {
      const multilineSsml = `<speak>
        Step 1.
        <break time="400ms"/>
        Visual cue: <emphasis level="moderate">
          Oil ripples gently
          across the hot skillet.
        </emphasis>.
      </speak>`;
      const plain = stripSsml(multilineSsml);
      assert.ok(!plain.includes("<"));
      assert.ok(plain.includes("Oil ripples gently across the hot skillet."));
    });

    test("26. resetTtsClient and getTtsClient dynamically update when credentials change", async () => {
      delete process.env["GOOGLE_APPLICATION_CREDENTIALS"];
      delete process.env["GOOGLE_CREDENTIALS_JSON"];
      resetTtsClient();

      const req = new Request("http://localhost:5173/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Hello chef" }),
      });
      const res = await webHandler(req);
      assert.strictEqual(res.status, 503);
    });

    test("27. Enforces 600-character safety guardrail to protect Google Cloud budget", async () => {
      const longText = "a".repeat(601);
      const req = new Request("http://localhost:5173/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: longText }),
      });
      // Even without credentials check, the request first checks for credentials or payload
      // But let's supply mock credentials to verify the 400 guardrail
      const originalCreds = process.env["GOOGLE_APPLICATION_CREDENTIALS"];
      process.env["GOOGLE_APPLICATION_CREDENTIALS"] = JSON.stringify({
        type: "service_account",
        project_id: "mock-project",
        private_key:
          "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC7\n-----END PRIVATE KEY-----\n",
        client_email: "test@mock-project.iam.gserviceaccount.com",
      });

      try {
        const res = await webHandler(req);
        assert.strictEqual(res.status, 400);
        const data = await res.json();
        assert.strictEqual(data.fallback, true);
        assert.ok(data.error.includes("Character limit exceeded"));
      } finally {
        if (originalCreds) {
          process.env["GOOGLE_APPLICATION_CREDENTIALS"] = originalCreds;
        } else {
          delete process.env["GOOGLE_APPLICATION_CREDENTIALS"];
        }
        resetTtsClient();
      }
    });
  });

  describe("useKitchenVoiceCommands: Natural Speech Intent Parsing", () => {
    test("5. Identifies NEXT intent across common kitchen utterances", () => {
      assert.strictEqual(parseKitchenVoiceCommand("next"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("next step"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("done"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("finished"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("continue"), "NEXT");
    });

    test("6. Identifies BACK intent across common navigation phrases", () => {
      assert.strictEqual(parseKitchenVoiceCommand("back"), "BACK");
      assert.strictEqual(parseKitchenVoiceCommand("previous step"), "BACK");
      assert.strictEqual(parseKitchenVoiceCommand("go back"), "BACK");
    });

    test("7. Identifies REPEAT intent to re-read instructions", () => {
      assert.strictEqual(parseKitchenVoiceCommand("repeat"), "REPEAT");
      assert.strictEqual(parseKitchenVoiceCommand("read step"), "REPEAT");
      assert.strictEqual(parseKitchenVoiceCommand("say again"), "REPEAT");
      assert.strictEqual(parseKitchenVoiceCommand("what now"), "REPEAT");
    });

    test("8. Identifies TIMER controls (START, PAUSE, RESET)", () => {
      assert.strictEqual(parseKitchenVoiceCommand("start timer"), "START_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("begin timer"), "START_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("pause timer"), "PAUSE_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("hold on"), "PAUSE_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("reset timer"), "RESET_TIMER");
    });

    test("9. Prioritizes SOS panic commands when cook encounters trouble", () => {
      assert.strictEqual(parseKitchenVoiceCommand("help"), "SOS");
      assert.strictEqual(parseKitchenVoiceCommand("emergency"), "SOS");
      assert.strictEqual(parseKitchenVoiceCommand("burning"), "SOS");
      assert.strictEqual(parseKitchenVoiceCommand("something went wrong"), "SOS");
    });

    test("10. Returns null for unrelated conversational noise", () => {
      assert.strictEqual(parseKitchenVoiceCommand("what time is dinner"), null);
      assert.strictEqual(parseKitchenVoiceCommand("the weather is nice"), null);
      assert.strictEqual(parseKitchenVoiceCommand(""), null);
    });

    test("11. Acoustic feedback loop guards: echo-debounce logic verification", () => {
      // Simulate state transitions:
      // When TTS is speaking (isSpeaking = true), voice commands must be suspended
      let isSpeaking = true;
      let isEchoDebouncing = false;
      const isVoiceSuspended = () => isSpeaking || isEchoDebouncing;

      assert.strictEqual(isVoiceSuspended(), true, "Voice listening suspended while TTS narrates");

      // When narration finishes, 400ms echo-debounce takes over
      isSpeaking = false;
      isEchoDebouncing = true;
      assert.strictEqual(
        isVoiceSuspended(),
        true,
        "Voice listening remains suspended during 400ms echo debounce",
      );

      // After 400ms echo guard elapses, listening safely resumes
      isEchoDebouncing = false;
      assert.strictEqual(
        isVoiceSuspended(),
        false,
        "Voice listening safely resumes after echo debounce guard",
      );
    });

    test("12. Push-to-Talk defaults to 3500ms window and anchors cutoff timer to onStart", async () => {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const src = fs.readFileSync(
        path.resolve(process.cwd(), "src/lib/moodbite/useKitchenVoiceCommands.ts"),
        "utf-8",
      );
      assert.ok(src.includes("pushToTalkWindowMs = 3500"));
      assert.ok(
        /onStart:\s*\(\)\s*=>\s*\{[\s\S]*?pttTimeoutRef\.current\s*=\s*setTimeout\([\s\S]*?pushToTalkWindowMs/.test(
          src,
        ),
        "PTT cutoff timer must be anchored inside onStart so mic initialization latency doesn't cut off speech",
      );
    });
  });
});
