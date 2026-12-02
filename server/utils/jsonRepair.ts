/**
 * JSON cleanup and structural repair utility for truncated or markdown-fenced LLM responses.
 */
export function cleanBrokenJson(raw: string): unknown {
  if (!raw || typeof raw !== "string") return {};
  let cleaned = raw.replace(/^```json\s*/i, "").replace(/\s*```$/i, "");
  cleaned = cleaned
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    let fixed = cleaned;

    for (let attempts = 0; attempts < 30; attempts++) {
      let candidate = fixed.trim();
      const appendStack: string[] = [];
      let inString = false;
      let escape = false;
      let lastQuoteStartIdx = -1;

      for (let i = 0; i < candidate.length; i++) {
        const c = candidate[i];
        if (escape) {
          escape = false;
          continue;
        }
        if (c === "\\") {
          escape = true;
          continue;
        }
        if (c === '"') {
          if (!inString) {
            inString = true;
            lastQuoteStartIdx = i;
          } else {
            inString = false;
          }
          continue;
        }

        if (!inString) {
          if (c === "{") appendStack.push("}");
          else if (c === "[") appendStack.push("]");
          else if (c === "}") appendStack.pop();
          else if (c === "]") appendStack.pop();
        }
      }

      // If we are mid-string at the end of generation
      if (inString) {
        const beforeQuote = candidate.slice(0, lastQuoteStartIdx).trim();
        const isValue = beforeQuote.endsWith(":");

        if (isValue) {
          candidate += '"';
        } else {
          // Truncated mid-key: drop the incomplete key and preceding comma
          candidate = candidate.slice(0, lastQuoteStartIdx).trim();
          candidate = candidate.replace(/,\s*$/, "");
          fixed = candidate;
          continue;
        }
      }

      // Truncated after a colon (e.g. "portionDetails": or "amount": )
      candidate = candidate.trim();
      if (candidate.endsWith(":")) {
        const beforeColon = candidate.slice(0, -1).trim();
        const lastQuote = beforeColon.lastIndexOf('"');
        if (lastQuote !== -1) {
          const firstQuote = beforeColon.lastIndexOf('"', lastQuote - 1);
          if (firstQuote !== -1) {
            candidate = beforeColon.slice(0, firstQuote).trim().replace(/,\s*$/, "");
            fixed = candidate;
            continue;
          }
        }
      }

      candidate = candidate.replace(/,\s*$/, "");

      // Re-scan bracket structure to close all open frames
      const testStack: string[] = [];
      let inStr = false;
      let esc = false;
      for (let i = 0; i < candidate.length; i++) {
        const c = candidate[i];
        if (esc) {
          esc = false;
          continue;
        }
        if (c === "\\") {
          esc = true;
          continue;
        }
        if (c === '"') {
          inStr = !inStr;
          continue;
        }
        if (!inStr) {
          if (c === "{") testStack.push("}");
          else if (c === "[") testStack.push("]");
          else if (c === "}") testStack.pop();
          else if (c === "]") testStack.pop();
        }
      }

      if (inStr) candidate += '"';
      candidate = candidate.replace(/,\s*$/, "");

      let closedCandidate = candidate;
      while (testStack.length > 0) {
        closedCandidate += testStack.pop();
      }

      try {
        return JSON.parse(closedCandidate);
      } catch {
        if (fixed.length > 10) {
          const lastSafe = Math.max(
            fixed.lastIndexOf(","),
            fixed.lastIndexOf("{"),
            fixed.lastIndexOf("["),
          );
          if (lastSafe > 0 && lastSafe < fixed.length - 1) {
            fixed = fixed.slice(0, lastSafe).trim();
            continue;
          }
        }
        break;
      }
    }

    throw new Error("Failed to recover truncated JSON");
  }
}
