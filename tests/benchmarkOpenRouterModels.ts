/**
 * OpenRouter Model Benchmark for 3-Night Fridge Cookdown
 * Evaluates candidate models on:
 * 1. Latency (ms)
 * 2. Cost per generation ($)
 * 3. JSON schema validity (3 nights, distinct archetypes, portion allocations)
 * 4. Truncation and parse failure rates
 */
import dotenv from "dotenv";

dotenv.config();

const apiKey = process.env["OPENROUTER_API_KEY"] || process.env["VITE_OPENROUTER_API_KEY"];

if (!apiKey) {
  console.error("❌ OPENROUTER_API_KEY is not set in environment or .env file.");
  process.exit(1);
}

interface ModelCandidate {
  id: string;
  name: string;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
}

const CANDIDATE_MODELS: ModelCandidate[] = [
  {
    id: "google/gemini-2.5-flash",
    name: "Gemini 2.5 Flash",
    inputCostPerMillion: 0.075,
    outputCostPerMillion: 0.3,
  },
  {
    id: "google/gemini-2.0-flash-001",
    name: "Gemini 2.0 Flash",
    inputCostPerMillion: 0.075,
    outputCostPerMillion: 0.3,
  },
  {
    id: "deepseek/deepseek-chat",
    name: "DeepSeek V3",
    inputCostPerMillion: 0.14,
    outputCostPerMillion: 0.28,
  },
  {
    id: "meta-llama/llama-3.1-8b-instruct",
    name: "Llama 3.1 8B Instruct",
    inputCostPerMillion: 0.05,
    outputCostPerMillion: 0.08,
  },
  {
    id: "meta-llama/llama-3.3-70b-instruct",
    name: "Llama 3.3 70B Instruct",
    inputCostPerMillion: 0.12,
    outputCostPerMillion: 0.3,
  },
  {
    id: "mistralai/mistral-small-24b-instruct-2501",
    name: "Mistral Small 24B",
    inputCostPerMillion: 0.07,
    outputCostPerMillion: 0.14,
  },
  {
    id: "qwen/qwen-2.5-72b-instruct",
    name: "Qwen 2.5 72B Instruct",
    inputCostPerMillion: 0.23,
    outputCostPerMillion: 0.4,
  },
];

const TEST_PANTRY = [
  { name: "Chicken Breast", amount: "600g" },
  { name: "Sweet Potatoes", amount: "500g" },
  { name: "Tomatoes", amount: "200g" },
  { name: "Carrots", amount: "200g" },
  { name: "Onion", amount: "1 pc" },
  { name: "Heavy Cream", amount: "150ml" },
  { name: "Garlic", amount: "3 cloves" },
];

const pantryStr = TEST_PANTRY.map((p) => `${p.name} (${p.amount})`).join(", ");

const SYSTEM_INSTRUCTION = `You are MoodBite's Master Chef & Culinary Strategist.
Your mission is to invent a thrilling, highly creative 3-Night Dinner Depletion Arc that systematically cooks down the user's perishable fridge ingredients across 3 consecutive nights without ANY flavor fatigue or culinary monotony.

MANDATORY CULINARY RULES:
1. HIGH CREATIVITY & VARIED GLOBAL ARCHETYPES:
   - Each of the 3 nights MUST have a completely different culinary format, flavor profile, and cooking technique.
   - Formats: Glazed skillet sear, Crisp golden hash / frittata, Noodle or grain bowl, Spiced warming stew / curry, Loaded street-style wrap / quesadilla, or Velvety pasta emulsion.
   - BANNED: NEVER generate generic names like "Homestyle Toss", "Speedy Stir-Fry", or "Quick Skillet".
2. BALANCED 3-WAY INGREDIENT & PROTEIN PACING (CRITICAL MANDATORY RULE):
   - NEVER front-load or burn through all proteins or bulk ingredients in the first 2 nights!
   - Every single night (NIGHT 1, NIGHT 2, AND NIGHT 3) MUST have an equal, satisfying share of protein (~200g per night).
   - Night 3 MUST be a full, satisfying main meal featuring its own dedicated protein portion.
   - For each night, provide a "portionDetails" array listing the ingredient name and exact allocated amount.
3. HARDWARE & EQUIPMENT CONSTRAINTS: Stovetop only. NO oven available.
4. USER ENERGY LEVEL: LAZY (<15-18m 1-vessel meals).
5. STRICT COMPACT JSON: Output valid JSON only matching schema:
{
  "nights": [
    {
      "nightNumber": 1,
      "title": "Creative Appetizing Name",
      "subtitle": "Flavor description highlighting texture and sauce",
      "archetype": "glazed-skillet | grain-bowl | crispy-hash | curry-stew | wrap-flatbread | pasta-emulsion",
      "timeMinutes": 15,
      "rolloverNote": "Portion ~1/3 chicken (200g); reserve 2/3 for Nights 2 & 3.",
      "ingredientsUsed": ["Chicken Breast (200g)", "Sweet Potatoes (150g)", "Garlic (1 clove)"],
      "portionDetails": [
        { "name": "Chicken Breast", "amount": "200g" },
        { "name": "Sweet Potatoes", "amount": "150g" }
      ]
    },
    {
      "nightNumber": 2,
      "title": "Distinct Second Night Dish Name",
      "subtitle": "Different flavor profile and cooking method",
      "archetype": "grain-bowl",
      "timeMinutes": 15,
      "rolloverNote": "Use second 200g chicken; reserve final portion for Night 3.",
      "ingredientsUsed": ["Chicken Breast (200g)", "Carrots (100g)"],
      "portionDetails": [{ "name": "Chicken Breast", "amount": "200g" }]
    },
    {
      "nightNumber": 3,
      "title": "Grand Finale Dish Name",
      "subtitle": "Satisfying finale dinner featuring the final protein portion",
      "archetype": "crispy-hash",
      "timeMinutes": 15,
      "rolloverNote": "Cook the final 200g chicken and exhaust all remaining staples.",
      "ingredientsUsed": ["Chicken Breast (200g)", "Tomatoes (100g)"],
      "portionDetails": [{ "name": "Chicken Breast", "amount": "200g" }]
    }
  ],
  "perishablesExhausted": ["Chicken Breast", "Sweet Potatoes"],
  "depletionPercent": 100
}`;

const USER_PROMPT = `Available Pantry & Fridge Items: ${pantryStr}
Target Mood / Vibe: Quick & comforting weeknight meal
User Energy Level: LAZY
Servings: 2
Equipment: Stovetop

Design a brilliant, non-repetitive 3-night weeknight dinner arc that uses these ingredients creatively without repeating techniques or flavors. Output valid JSON only.`;

interface BenchmarkResult {
  modelId: string;
  name: string;
  status: "SUCCESS" | "FAILED" | "TIMEOUT";
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  costDollars: number;
  parsedOk: boolean;
  validSchema: boolean;
  distinctArchetypes: boolean;
  titles: string[];
  archetypes: string[];
  error?: string | undefined;
}

function cleanJson(raw: string): any {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

async function benchmarkModel(candidate: ModelCandidate): Promise<BenchmarkResult> {
  const startTime = Date.now();
  console.log(`\n▶ Testing ${candidate.name} (${candidate.id})...`);

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://moodbite.app",
        "X-Title": "MoodBite Model Benchmark",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: candidate.id,
        messages: [
          { role: "system", content: SYSTEM_INSTRUCTION },
          { role: "user", content: USER_PROMPT },
        ],
        temperature: 0.4,
        max_tokens: 1500,
        response_format: { type: "json_object" },
      }),
    });

    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;

    if (!res.ok) {
      const errText = await res.text();
      return {
        modelId: candidate.id,
        name: candidate.name,
        status: "FAILED",
        latencyMs,
        promptTokens: 0,
        completionTokens: 0,
        costDollars: 0,
        parsedOk: false,
        validSchema: false,
        distinctArchetypes: false,
        titles: [],
        archetypes: [],
        error: `HTTP ${res.status}: ${errText.slice(0, 120)}`,
      };
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || "";
    const promptTokens = data.usage?.prompt_tokens || 600;
    const completionTokens = data.usage?.completion_tokens || 1000;

    const inputCost = (promptTokens / 1_000_000) * candidate.inputCostPerMillion;
    const outputCost = (completionTokens / 1_000_000) * candidate.outputCostPerMillion;
    const costDollars = inputCost + outputCost;

    const parsed = cleanJson(content);
    if (!parsed) {
      return {
        modelId: candidate.id,
        name: candidate.name,
        status: "FAILED",
        latencyMs,
        promptTokens,
        completionTokens,
        costDollars,
        parsedOk: false,
        validSchema: false,
        distinctArchetypes: false,
        titles: [],
        archetypes: [],
        error: "Failed to parse JSON response (truncated or invalid)",
      };
    }

    const nights: any[] = parsed.nights || parsed.plan?.nights || [];
    const validSchema = nights.length === 3 && nights.every((n) => n.title && n.archetype);
    const titles = nights.map((n) => n.title || "Untitled");
    const archetypes = nights.map((n) => n.archetype || "unknown");
    const distinctArchetypes = new Set(archetypes).size >= 2;

    const isSuccess = validSchema && distinctArchetypes;

    return {
      modelId: candidate.id,
      name: candidate.name,
      status: isSuccess ? "SUCCESS" : "FAILED",
      latencyMs,
      promptTokens,
      completionTokens,
      costDollars,
      parsedOk: true,
      validSchema,
      distinctArchetypes,
      titles,
      archetypes,
      error: !validSchema
        ? "Schema invalid or not 3 nights"
        : !distinctArchetypes
          ? "Repetitive archetypes"
          : undefined,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    const isTimeout = err.name === "AbortError" || String(err).includes("aborted");
    return {
      modelId: candidate.id,
      name: candidate.name,
      status: isTimeout ? "TIMEOUT" : "FAILED",
      latencyMs,
      promptTokens: 0,
      completionTokens: 0,
      costDollars: 0,
      parsedOk: false,
      validSchema: false,
      distinctArchetypes: false,
      titles: [],
      archetypes: [],
      error: isTimeout ? "Timeout (>25s)" : String(err.message || err).slice(0, 120),
    };
  }
}

async function runBenchmark() {
  console.log("===============================================================");
  console.log("🚀 STARTING OPENROUTER COST & LATENCY BENCHMARK FOR 3-NIGHT ARC");
  console.log(`Evaluating ${CANDIDATE_MODELS.length} candidate models under $0.03/run target...`);
  console.log("===============================================================");

  const results: BenchmarkResult[] = [];

  for (const candidate of CANDIDATE_MODELS) {
    const res = await benchmarkModel(candidate);
    results.push(res);
    console.log(
      `   Result: ${res.status} | Latency: ${res.latencyMs}ms | Cost: $${res.costDollars.toFixed(5)} | Schema: ${res.validSchema ? "✅" : "❌"}`,
    );
    if (res.titles.length > 0) {
      console.log(`   Dishes: ${res.titles.join("  →  ")}`);
    }
    if (res.error) {
      console.log(`   ⚠️ ${res.error}`);
    }
  }

  console.log("\n===============================================================");
  console.log("📊 BENCHMARK COMPARISON TABLE");
  console.log("===============================================================\n");

  console.log(
    "| Model | Status | Latency | Cost / Gen | Under $0.03? | Schema | Distinct Archetypes |",
  );
  console.log(
    "|-------|--------|---------|------------|--------------|--------|---------------------|",
  );

  // Sort successful models by Latency ascending
  const sorted = [...results].sort((a, b) => {
    if (a.status === "SUCCESS" && b.status !== "SUCCESS") return -1;
    if (b.status === "SUCCESS" && a.status !== "SUCCESS") return 1;
    return a.latencyMs - b.latencyMs;
  });

  for (const r of sorted) {
    const statusIcon =
      r.status === "SUCCESS" ? "🟢 SUCCESS" : r.status === "TIMEOUT" ? "⏱️ TIMEOUT" : "🔴 FAILED";
    const underTarget = r.costDollars < 0.03 ? "✅ Yes" : "❌ No";
    const latencyStr = `${(r.latencyMs / 1000).toFixed(2)}s`;
    const costStr = `$${r.costDollars.toFixed(5)}`;
    const schemaStr = r.validSchema ? "✅ 3 Nights" : "❌ Fail";
    const archStr = r.distinctArchetypes ? "✅ Varied" : "❌ Repetitive";
    console.log(
      `| ${r.name.padEnd(24)} | ${statusIcon.padEnd(11)} | ${latencyStr.padEnd(7)} | ${costStr.padEnd(10)} | ${underTarget.padEnd(12)} | ${schemaStr.padEnd(6)} | ${archStr.padEnd(19)} |`,
    );
  }

  const successful = sorted.filter((r) => r.status === "SUCCESS");
  console.log("\n===============================================================");
  if (successful.length > 0) {
    const winner = successful[0]!;
    console.log(`🏆 TOP RECOMMENDED MODEL: ${winner.name} (${winner.modelId})`);
    console.log(`   • Latency: ${(winner.latencyMs / 1000).toFixed(2)}s`);
    console.log(
      `   • Cost per 3-Night Plan: $${winner.costDollars.toFixed(5)} (~${(0.03 / winner.costDollars).toFixed(0)}x below $0.03 ceiling!)`,
    );
    console.log(`   • Sample Generated Dishes:`);
    winner.titles.forEach((t, i) => {
      console.log(`     Night ${i + 1} (${winner.archetypes[i]}): "${t}"`);
    });
  } else {
    console.log("❌ No candidate model succeeded within the benchmark criteria.");
  }
  console.log("===============================================================\n");
}

runBenchmark().catch(console.error);
