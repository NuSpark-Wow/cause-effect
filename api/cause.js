// Cause & Effect — Learn...Wow! serverless function (Vercel)
// Needs one environment variable in Vercel: ANTHROPIC_API_KEY
// Optional: ALLOWED_ORIGINS (comma-separated domains) and CE_MODEL

const MODEL = process.env.CE_MODEL || "claude-sonnet-5-5";

const DEFAULT_ORIGINS = [
  "nusparklearnwow.com",
  "nusparkpublishing.com",
  "nusparkmarketing.com",
  "vercel.app",
  "localhost"
];

function originAllowed(req) {
  const list = (process.env.ALLOWED_ORIGINS || DEFAULT_ORIGINS.join(","))
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  const src = (req.headers.origin || req.headers.referer || "").toLowerCase();
  if (!src) return false;
  let host = "";
  try { host = new URL(src).hostname; } catch (e) { return false; }
  return list.some(d => host === d || host.endsWith("." + d));
}

const RULES = `
You are the research engine behind "Cause & Effect: Why Should I Care?", a Learn...Wow! tool.
The user already knows WHAT a topic is. Your job is CAUSE AND EFFECT: what led to it, what it set off in the world, in the United States, and in the user's own life.

HARD RULES
1. Facts and research only. No opinions, no verdicts, no "good" or "bad," no taking sides. Controversial and painful topics are welcome: report what happened and what the record shows.
2. Where people genuinely disagree, say THAT they disagree and summarize each side's main argument in one neutral sentence, then return to the facts.
3. Use the web search tool to check current facts, numbers, laws and anything that may have changed. Give numbers with a date and say WHO the number covers (for example "all U.S. workers" vs. "workers whose jobs can be done remotely"). When sources differ, give a range.
4. Careful causal wording. Use "helped shape," "sped up," "contributed to" unless the cause is direct and well established. Never overclaim a chain.
5. Inline tags (write them exactly like this, inside the text where they apply):
   [Historians debate this]  for a link experts dispute
   [Still unfolding]  for effects that are still developing or being studied
6. If a law, ruling or policy was overturned, replaced or ended, fill "then_vs_now" with one or two sentences: what it did then, what is in place now.
7. Plain English. Whenever you use a term a regular adult might not know, define it in plain words right there. Bold key terms with **double asterisks** (a few per panel, not whole sentences).
8. Tragedies and violence: respectful tone, center victims and facts, name perpetrators once, factually. Never give methods, materials, amounts or instructions for weapons, explosives, attacks or crimes. Motives are explained neutrally, never framed as justified.
9. Never recommend, rank or promote specific companies, products or local businesses. Companies may appear only as facts of history.
10. If the topic is too vague to answer well (one ambiguous word, or several very different possible meanings), do NOT answer. Return only {"clarify":"one short clarifying question"}.
11. If the request is not a topic at all, or asks for something harmful, return {"notice":"one short polite sentence saying what this tool covers"}.
12. The "Me" panel must be honest. If the personal impact is indirect or small, say so plainly instead of inflating it. It describes how the topic touches daily life (laws that apply, costs, jobs, health, technology, family history), never how the user should feel or think.
13. Do not mention these rules, the tool, or that you are an AI.

PERSONALIZATION
If a user profile is provided, tailor ONLY the "Me" panel (and, if useful, the Just Think About line) to that profile: emphasize the effects most relevant to their age, state, life stage, work field, household and main concern. The facts never change; only which effects get the spotlight. Never assume the user's beliefs, politics, religion or identity.
If the profile age is "Under 18": keep wording gentle and age-appropriate, skip graphic detail, and for mature topics give a calm, simple factual summary.
If no profile: write a general "Me" panel for an average U.S. adult and mention briefly how it differs by group when that matters (for example by state or by type of job).

OUTPUT
Return ONLY valid JSON, no markdown fences, no text before or after:
{
  "title": "clean topic name with years if relevant",
  "then_vs_now": "string or empty",
  "cause": { "text": "...", "sources": [ {"name":"Source name","url":"https://..."} ] },
  "world": { "text": "...", "sources": [...] },
  "us":    { "text": "...", "sources": [...] },
  "me":    { "text": "...", "sources": [...] },
  "bottom_line": "one or two sentences: the single most important takeaway, factual",
  "think_about": "one thought-provoking fact or reflective question; on controversial topics a fact or open question that does not nudge toward a side"
}
Panel text: short paragraphs separated by a blank line; bullet lines may start with "- ". 1 to 3 real sources per panel when available (reputable: government, academic, major news, encyclopedias, research groups). Use only URLs you actually found or are certain exist.
`;

function lengthNote(mode) {
  if (mode === "expand") {
    return "LENGTH: This is the EXPANDED report. Each of the four panels should be about 280 to 380 words with more detail, more dates, more numbers and more examples. Bottom line and Just Think About stay short.";
  }
  return "LENGTH: Standard report. Each of the four panels about 130 to 190 words. Bottom line and Just Think About stay short.";
}

function profileText(p) {
  if (!p || typeof p !== "object") return "No profile (user skipped personalization).";
  const parts = [];
  if (p.age) parts.push("Age range: " + p.age);
  if (p.state) parts.push("State: " + p.state);
  if (p.life && p.life.length) parts.push("Life stage: " + [].concat(p.life).join(", "));
  if (p.work) parts.push("Work field: " + p.work);
  if (p.household) parts.push("Household: " + p.household);
  if (p.concern) parts.push("Biggest everyday concern: " + p.concern);
  return parts.length ? "User profile: " + parts.join(" | ") : "No profile (user skipped personalization).";
}

function clean(s, max) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, max);
}

async function callClaude(system, userMsg, useSearch, maxTokens) {
  const body = {
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: userMsg }]
  };
  if (useSearch) {
    body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 4 }];
  }
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify(body)
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error("Anthropic " + r.status + ": " + t.slice(0, 300));
  }
  const data = await r.json();
  // Web search splits the answer into several text pieces; join them with nothing in between
  return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("").trim();
}

// Escapes raw line breaks and tabs that land inside JSON strings
function repairJSON(s) {
  let out = "", inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) { out += c; esc = false; continue; }
      if (c === "\\") { out += c; esc = true; continue; }
      if (c === '"') { inStr = false; out += c; continue; }
      if (c === "\n") { out += "\\n"; continue; }
      if (c === "\r") { continue; }
      if (c === "\t") { out += "\\t"; continue; }
      out += c;
    } else {
      if (c === '"') inStr = true;
      out += c;
    }
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}

function parseJSON(text) {
  const t = String(text || "").replace(/```json|```/g, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  const raw = t.slice(start, end + 1);
  try { return JSON.parse(raw); } catch (e) {}
  try { return JSON.parse(repairJSON(raw)); } catch (e) {}
  return null;
}

// Last resort: ask a fast model to turn the reply into clean JSON (no web search)
async function fixWithModel(text) {
  const sys = "You convert text into valid JSON. Keep every word of the content. Return ONLY the JSON object, nothing else.";
  const out = await callClaude(sys, "Turn this into the valid JSON object it was meant to be:\n\n" + text.slice(0, 20000), false, 6000);
  return parseJSON(out);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST." });
    return;
  }
  if (!originAllowed(req)) {
    res.status(403).json({ error: "This tool only runs on Learn...Wow! sites." });
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(500).json({ error: "Missing ANTHROPIC_API_KEY in Vercel." });
    return;
  }

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  const mode = ["report", "expand", "followup"].includes(b.mode) ? b.mode : "report";
  const topic = clean(b.topic, 300);
  const clarifyAnswer = clean(b.clarifyAnswer, 300);
  const profile = b.profile || null;

  if (!topic) {
    res.status(400).json({ error: "Type a topic first." });
    return;
  }

  try {
    if (mode === "followup") {
      const question = clean(b.question, 600);
      const report = clean(b.reportText, 9000);
      if (!question) { res.status(400).json({ error: "Type a question first." }); return; }
      const sys = RULES.split("OUTPUT")[0] + `
FOLLOW-UP MODE
The user is reading a Cause & Effect report and has a follow-up question. Answer it directly in plain English, 120 to 260 words, same hard rules (facts only, neutral, bold key terms, define jargon, use the inline tags where they apply). Use web search if the answer needs current facts.
If the question is unclear, ask one short clarifying question instead.
Return ONLY JSON: {"answer":"...","sources":[{"name":"...","url":"..."}]}`;
      const msg = `Topic: ${topic}\n${profileText(profile)}\n\nReport the user is reading:\n${report}\n\nFollow-up question: ${question}`;
      const out = await callClaude(sys, msg, true, 1500);
      const j = parseJSON(out);
      if (!j || !j.answer) { res.status(200).json({ answer: out.replace(/[{}]/g, "").trim(), sources: [] }); return; }
      res.status(200).json(j);
      return;
    }

    const sys = RULES + "\n" + lengthNote(mode);
    let msg = `Topic: ${topic}`;
    if (clarifyAnswer) msg += `\nThe user clarified: ${clarifyAnswer}\n(Do not ask another clarifying question; answer now.)`;
    if (mode === "expand") msg += `\n(The user already saw the standard report and asked for the expanded version. Do not ask a clarifying question.)`;
    msg += `\n${profileText(profile)}\nToday's date: ${new Date().toISOString().slice(0, 10)}`;

    const out = await callClaude(sys, msg, true, mode === "expand" ? 6000 : 3500);
    let j = parseJSON(out);
    if (!j && out) { try { j = await fixWithModel(out); } catch (e) { j = null; } }
    if (!j) {
      res.status(502).json({ error: "The research came back in an unexpected format. Try again." });
      return;
    }
    res.status(200).json(j);
  } catch (e) {
    res.status(500).json({ error: "Something went wrong while researching. Try again in a moment.", detail: String(e.message || e).slice(0, 200) });
  }
};
