// app.js
// Pattern: OCR and voice capture stay on-device (Tesseract.js / Web Speech API).
// Only the extracted TEXT is sent to the backend, which proxies Gemini.
// Objective answers auto-grade. Subjective answers always get a "needs review" flag.

const API = {
  generateQuestions: (body) =>
    fetch("/api/generate-questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()),
  grade: (body) =>
    fetch("/api/grade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json()),
};

let currentProfile = null;
let syllabusData = null;

// ---------------- Profile setup ----------------

async function initProfiles() {
  try {
    syllabusData = await Syllabus.load();
  } catch (err) {
    console.error("Failed to load syllabus config:", err);
    document.getElementById("profile-form").innerHTML =
      `<p class="page-hint" style="color:#C24C3D">Couldn't load the syllabus config.<br/>` +
      `<strong>Details:</strong> ${err.message}<br/><br/>` +
      `If this says "HTTP 404", the <code>config</code> folder isn't sitting next to ` +
      `<code>backend</code> and <code>frontend</code> — check your unzipped folder structure. ` +
      `Check the terminal running <code>npm start</code>: it now prints whether it FOUND or ` +
      `is MISSING the config file and its exact expected path.</p>`;
    return;
  }

  const boardSel = document.getElementById("p-board");
  const gradeSel = document.getElementById("p-grade");

  Syllabus.boards(syllabusData).forEach((b) => {
    const opt = document.createElement("option");
    opt.value = b.id; opt.textContent = b.label;
    boardSel.appendChild(opt);
  });

  function refreshGrades() {
    gradeSel.innerHTML = "";
    Syllabus.grades(syllabusData, boardSel.value).forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g; opt.textContent = `Grade ${g}`;
      gradeSel.appendChild(opt);
    });
  }
  boardSel.addEventListener("change", refreshGrades);
  refreshGrades();

  await renderProfileList();

  document.getElementById("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const profile = {
      id: "kid_" + Date.now().toString(36), // pseudonymous ID — this, not the name, is what we'd send anywhere
      name: document.getElementById("p-name").value.trim(),
      board: boardSel.value,
      grade: gradeSel.value,
      createdAtIST: nowISTClient(),
    };
    await Store.addProfile(profile);
    e.target.reset();
    await renderProfileList();
  });
}

async function renderProfileList() {
  const list = document.getElementById("profile-list");
  list.innerHTML = "";
  const profiles = await Store.getProfiles();
  profiles.forEach((p) => {
    const chip = document.createElement("div");
    chip.className = "profile-chip";
    chip.innerHTML = `${p.name}<span class="chip-sub">${syllabusData.boards[p.board]?.label || p.board} · Grade ${p.grade}</span>`;
    chip.addEventListener("click", () => openLearnView(p));
    list.appendChild(chip);
  });
}

// ---------------- Learn / answer flow ----------------

function switchView(id) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = true));
  document.getElementById(id).hidden = false;
}

async function openLearnView(profile) {
  currentProfile = profile;
  document.getElementById("learn-heading").textContent = `${profile.name}'s notebook`;
  const subjSel = document.getElementById("l-subject");
  subjSel.innerHTML = "";
  Syllabus.subjects(syllabusData, profile.board, profile.grade).forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s; opt.textContent = s[0].toUpperCase() + s.slice(1);
    subjSel.appendChild(opt);
  });
  document.getElementById("quiz-area").innerHTML = "";
  switchView("view-learn");
}

document.getElementById("back-to-profiles").addEventListener("click", () => switchView("view-profiles"));

// ---------------- Dashboard / backup ----------------

document.getElementById("open-dashboard").addEventListener("click", async () => {
  await renderDashboard();
  switchView("view-dashboard");
});
document.getElementById("back-from-dashboard").addEventListener("click", () => switchView("view-profiles"));

async function renderDashboard() {
  const content = document.getElementById("dashboard-content");
  const profiles = await Store.getProfiles();
  if (profiles.length === 0) {
    content.innerHTML = `<p class="page-hint">No children added yet.</p>`;
  } else {
    const rows = await Promise.all(profiles.map(async (p) => {
      const attempts = await Store.getAttemptsForProfile(p.id);
      const graded = attempts.filter((a) => typeof a.marksAwarded === "number");
      const pendingReview = attempts.filter((a) => a.needsReview).length;
      const totalMarks = graded.reduce((s, a) => s + (a.totalMarks || 0), 0);
      const gotMarks = graded.reduce((s, a) => s + (a.marksAwarded || 0), 0);
      const pct = totalMarks ? Math.round((gotMarks / totalMarks) * 100) : null;
      return `<div class="card">
        <strong>${p.name}</strong> — ${p.board.replace(/_/g, " ")}, Grade ${p.grade}<br/>
        <span class="status-line">${attempts.length} question${attempts.length === 1 ? "" : "s"} attempted
        ${pct !== null ? ` · ${pct}% overall` : ""} · ${pendingReview} awaiting your review</span>
      </div>`;
    }));
    content.innerHTML = rows.join("");
  }

  await DriveUI.refreshPanel();
}

document.getElementById("drive-connect-btn").addEventListener("click", () => DriveUI.connect());

document.getElementById("drive-save-retention").addEventListener("click", async () => {
  const days = Number(document.getElementById("drive-retention").value);
  const r = await DriveUI.saveRetention(days);
  if (r.error) alert(r.error);
});

document.getElementById("drive-backup-now").addEventListener("click", async (e) => {
  e.target.disabled = true;
  e.target.textContent = "Backing up...";
  const r = await DriveUI.backupNow();
  e.target.disabled = false;
  e.target.textContent = "Back up now";
  if (r.error) return alert(r.error);
  await DriveUI.refreshPanel();
});

// OCR: chapter photo -> text, entirely client-side via Tesseract.js
document.getElementById("l-chapter-image").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const status = document.getElementById("l-ocr-status");
  status.textContent = "Reading the page... (this happens on your device)";
  const { data } = await Tesseract.recognize(file, "eng");
  document.getElementById("l-chapter-text").value = data.text.trim();
  status.textContent = "Text extracted. Check it over before generating questions — OCR can misread a line or two.";
});

document.getElementById("l-generate").addEventListener("click", async () => {
  const chapterText = document.getElementById("l-chapter-text").value.trim();
  const subject = document.getElementById("l-subject").value;
  if (!chapterText) return alert("Paste or scan the chapter text first.");

  const status = document.getElementById("l-ocr-status");
  status.textContent = "Setting today's questions...";

  const { questions, error } = await API.generateQuestions({
    chapterText, board: currentProfile.board, grade: currentProfile.grade, subject,
  });
  status.textContent = error ? `Could not generate questions: ${error}` : "";
  if (questions) renderQuiz(questions);
});

function renderQuiz(questions) {
  const area = document.getElementById("quiz-area");
  area.innerHTML = "";
  questions.forEach((q, i) => area.appendChild(buildQuestionCard(q, i)));
}

function buildQuestionCard(q, idx) {
  const card = document.createElement("div");
  card.className = "card question-card";
  card.innerHTML = `
    <span class="question-marks">${q.marks || 1} mark${(q.marks || 1) > 1 ? "s" : ""}</span>
    <strong>Q${idx + 1}.</strong> ${escapeHtml(q.question)}
    <div class="answer-controls">
      <button data-action="type">Type answer</button>
      <button data-action="voice">Speak answer</button>
      <button data-action="image">Upload written answer</button>
    </div>
    <div class="answer-input" hidden>
      <textarea rows="2" placeholder="Answer..."></textarea>
      <button class="btn-primary submit-answer">Check answer</button>
    </div>
    <input type="file" class="hidden-file-input" accept="image/*" hidden />
    <div class="grade-result"></div>
  `;

  const inputArea = card.querySelector(".answer-input");
  const textarea = card.querySelector("textarea");
  const fileInput = card.querySelector(".hidden-file-input");

  card.querySelector('[data-action="type"]').addEventListener("click", () => {
    inputArea.hidden = false; textarea.focus();
  });

  card.querySelector('[data-action="voice"]').addEventListener("click", (e) => {
    startVoiceCapture(e.target, textarea, inputArea);
  });

  card.querySelector('[data-action="image"]').addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    if (!file) return;
    inputArea.hidden = false;
    textarea.value = "Reading handwriting...";
    const { data } = await Tesseract.recognize(file, "eng");
    textarea.value = data.text.trim();
  });

  card.querySelector(".submit-answer").addEventListener("click", async () => {
    const answerText = textarea.value.trim();
    if (!answerText) return;
    await submitAnswer(q, answerText, card.querySelector(".grade-result"));
  });

  return card;
}

function startVoiceCapture(button, textarea, inputArea) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    alert("Voice capture isn't supported in this browser. Use type or upload instead.");
    return;
  }
  inputArea.hidden = false;
  const recognition = new SR();
  recognition.lang = "en-IN";
  recognition.onstart = () => button.classList.add("recording");
  recognition.onend = () => button.classList.remove("recording");
  recognition.onresult = (e) => {
    textarea.value = Array.from(e.results).map((r) => r[0].transcript).join(" ");
  };
  recognition.start();
}

async function submitAnswer(question, answerText, resultEl) {
  resultEl.innerHTML = `<div class="grade-mark pending">Checking...</div>`;

  const { result, error } = await API.grade({
    question: question.question,
    studentAnswerText: answerText,
    type: question.type,
    correctAnswer: question.correctAnswer,
    modelAnswer: question.modelAnswer,
    rubric: question.rubric,
    marks: question.marks,
  });

  if (error) {
    resultEl.innerHTML = `<div class="grade-mark pending">Could not grade: ${error}</div>`;
    return;
  }

  const needsReview = !!result.needsHumanReview;
  const verdictClass = needsReview ? "pending" : result.verdict === "correct" ? "correct" : "incorrect";
  const reviewBadge = needsReview ? `<span class="badge-review">Awaiting parent review</span>` : "";

  resultEl.innerHTML = `<div class="grade-mark ${verdictClass}">
    ${result.marksAwarded ?? "?"} / ${result.totalMarks ?? question.marks ?? 1} marks ${reviewBadge}
    <br/>${escapeHtml(result.feedback || "")}
  </div>`;

  if (currentProfile) {
    await Store.addAttempt({
      profileId: currentProfile.id,
      question: question.question,
      subject: document.getElementById("l-subject").value,
      answerText,
      marksAwarded: result.marksAwarded,
      totalMarks: result.totalMarks,
      needsReview,
      gradedAtIST: nowISTClient(),
    });
  }
}

// ---------------- Utils ----------------

function escapeHtml(s) {
  const d = document.createElement("div");
  d.textContent = s || "";
  return d.innerHTML;
}

function nowISTClient() {
  // Standing project rule: IST-only, computed explicitly, not via browser locale.
  const utcMs = Date.now() + new Date().getTimezoneOffset() * 60000;
  const ist = new Date(utcMs + (5 * 60 + 30) * 60000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${ist.getFullYear()}-${pad(ist.getMonth() + 1)}-${pad(ist.getDate())} ${pad(ist.getHours())}:${pad(ist.getMinutes())} IST`;
}

initProfiles();
