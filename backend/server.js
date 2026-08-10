// server.js
// Backend proxy for Gemini API. The API key NEVER goes to the browser.
// All timestamps in this project are IST-only (see utils/time.js) — no UTC, no auto-locale.

const fs = require("fs");
const express = require("express");
const cors = require("cors");
const path = require("path");
const { callGemini } = require("./gemini");
const { nowIST } = require("./time");
const Drive = require("./drive");

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

// ---- Simple in-memory queue so we don't blow through Gemini free-tier RPM/RPD limits ----
// Free tier is roughly 15 requests/minute depending on model. This queue serializes
// calls with a minimum gap so a burst of kids submitting answers doesn't 429.
const MIN_GAP_MS = 4200; // ~14 req/min ceiling, safely under most free-tier RPM caps
let queue = Promise.resolve();
function enqueue(fn) {
  const run = () => fn();
  const result = queue.then(run, run);
  queue = result.then(
    () => new Promise((r) => setTimeout(r, MIN_GAP_MS)),
    () => new Promise((r) => setTimeout(r, MIN_GAP_MS))
  );
  return result;
}

// ---- Model routing by task type ----
// Cheapest capable model for routine/objective work, stronger model only where
// grading judgment actually matters (subjective, board-critical answers).
const MODEL_FOR_TASK = {
  objective_grade: "gemini-2.0-flash-lite",
  question_gen: "gemini-2.5-flash",
  subjective_grade: "gemini-2.5-pro",
};

function log(route, taskType, model) {
  console.log(`[${nowIST()}] ${route} task=${taskType} model=${model}`);
}

// ---- Generate exam-style questions grounded strictly in uploaded chapter text ----
app.post("/api/generate-questions", async (req, res) => {
  const { chapterText, board, grade, subject, questionCount = 5 } = req.body;
  if (!chapterText || !board || !grade || !subject) {
    return res.status(400).json({ error: "chapterText, board, grade, subject are required" });
  }

  const model = MODEL_FOR_TASK.question_gen;
  log("generate-questions", "question_gen", model);

  const prompt = `You are an exam-question setter for the ${board} board, Grade ${grade}, subject: ${subject}.
Generate ${questionCount} exam-style questions STRICTLY from the chapter text below. Do not introduce facts,
figures, or topics that are not present in the text. Mark each question as "objective" (single correct
answer: MCQ, fill-in-blank, one-word, numeric) or "subjective" (explanation/reasoning, partial-credit possible).
For objective questions include the exact correct answer. For subjective questions include a short model
answer and a 3-point rubric (what a full-credit answer must contain).

Respond ONLY as JSON, an array of objects with fields:
{ "question": string, "type": "objective"|"subjective", "correctAnswer": string (objective only),
  "modelAnswer": string (subjective only), "rubric": string[] (subjective only), "marks": number }

Chapter text:
"""${chapterText}"""`;

  try {
    const result = await enqueue(() => callGemini(model, prompt));
    res.json({ model, generatedAt: nowIST(), questions: result });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Gemini call failed", detail: String(err.message || err) });
  }
});

// ---- Grade an answer. Routes to a cheap model for objective, a stronger model for subjective. ----
app.post("/api/grade", async (req, res) => {
  const { question, studentAnswerText, type, correctAnswer, modelAnswer, rubric, marks } = req.body;
  if (!question || !studentAnswerText || !type) {
    return res.status(400).json({ error: "question, studentAnswerText, type are required" });
  }

  const taskType = type === "objective" ? "objective_grade" : "subjective_grade";
  const model = MODEL_FOR_TASK[taskType];
  log("grade", taskType, model);

  let prompt;
  if (type === "objective") {
    prompt = `Question: ${question}
Correct answer: ${correctAnswer}
Student's answer (may contain OCR/speech-to-text errors, use judgement): ${studentAnswerText}

Grade this as correct, incorrect, or "uncertain" if the student's answer looks like a plausible OCR/STT
misread of the correct answer rather than a genuine wrong answer. Respond ONLY as JSON:
{ "verdict": "correct"|"incorrect"|"uncertain", "marksAwarded": number, "totalMarks": ${marks || 1},
  "feedback": string (one short sentence, written for a child) }`;
  } else {
    prompt = `Question (${marks || 3} marks): ${question}
Model answer: ${modelAnswer}
Rubric — full credit requires: ${JSON.stringify(rubric || [])}
Student's answer: ${studentAnswerText}

Grade with PARTIAL CREDIT. Identify which specific rubric points the student covered, in their own words —
do not require exact phrase matches. Respond ONLY as JSON:
{ "marksAwarded": number, "totalMarks": ${marks || 3}, "pointsCovered": string[], "pointsMissing": string[],
  "feedback": string (2-3 sentences, written for a child, specific and encouraging),
  "needsHumanReview": true }`;
  }

  try {
    const result = await enqueue(() => callGemini(model, prompt));
    // Subjective grades are always flagged for a parent/teacher to confirm — never auto-final.
    if (type !== "objective") result.needsHumanReview = true;
    res.json({ model, gradedAt: nowIST(), result });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Gemini call failed", detail: String(err.message || err) });
  }
});

// ---------------- Google Drive backup ----------------

app.get("/api/drive/status", (req, res) => {
  const settings = Drive.getSettings();
  res.json({ connected: Drive.isConnected(), ...settings });
});

app.get("/api/drive/auth-url", (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return res.status(400).json({ error: "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set in .env" });
  }
  res.json({ url: Drive.getAuthUrl() });
});

app.get("/api/drive/oauth2callback", async (req, res) => {
  try {
    await Drive.handleOAuthCallback(req.query.code);
    res.redirect("/?driveConnected=1");
  } catch (err) {
    console.error(err);
    res.status(500).send("Google Drive connection failed. Close this tab and try again.");
  }
});

app.post("/api/drive/retention", (req, res) => {
  const days = Number(req.body.retentionDays);
  if (!Number.isFinite(days) || days < 1) {
    return res.status(400).json({ error: "retentionDays must be a positive number" });
  }
  Drive.saveSettings({ retentionDays: days });
  res.json({ ok: true, retentionDays: days });
});

app.post("/api/drive/backup-now", async (req, res) => {
  if (!Drive.isConnected()) return res.status(400).json({ error: "Google Drive is not connected yet" });
  try {
    const result = await Drive.backupNow(req.body.data || {});
    log("backup-now", "drive_backup", "n/a");
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: "Backup failed", detail: String(err.message || err) });
  }
});



app.use(express.static(path.join(__dirname, "..", "frontend")));
app.use("/config", express.static(path.join(__dirname, "..", "config")));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`[${nowIST()}] Kid Tutor backend running on port ${PORT}`);
  console.log(`[${nowIST()}] Remember to set GEMINI_API_KEY in .env (paid or free tier)`);

  // Startup self-check: confirm the folders this server depends on actually exist
  // where it expects them. If these print MISSING, the folder structure is wrong
  // (e.g. config/ wasn't extracted alongside backend/ and frontend/).
  const configPath = path.join(__dirname, "..", "config", "syllabus", "sample.json");
  const frontendPath = path.join(__dirname, "..", "frontend", "index.html");
  console.log(`[${nowIST()}] Syllabus config: ${fs.existsSync(configPath) ? "FOUND" : "MISSING"} at ${configPath}`);
  console.log(`[${nowIST()}] Frontend index:  ${fs.existsSync(frontendPath) ? "FOUND" : "MISSING"} at ${frontendPath}`);
});
