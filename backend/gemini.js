// gemini.js
// Thin wrapper around the Gemini API. Key is read from env — never hardcode it,
// never send it to the frontend.

const API_KEY = process.env.GEMINI_API_KEY;
const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

async function callGemini(model, prompt) {
  if (!API_KEY) {
    throw new Error("GEMINI_API_KEY is not set. Add it to backend/.env");
  }

  const url = `${BASE_URL}/${model}:generateContent?key=${API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3, // low temperature — we want consistent grading, not creative variance
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Gemini API ${response.status}: ${errText.slice(0, 300)}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Gemini returned no content — check safety blocks or quota (candidates: " + JSON.stringify(data?.candidates || data) + ")");
  }

  try {
    return JSON.parse(text);
  } catch {
    // Model occasionally wraps JSON in prose despite instructions — try to salvage it.
    const match = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Gemini response was not valid JSON: " + text.slice(0, 200));
  }
}

module.exports = { callGemini };
