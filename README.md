# Notebook — Home Tutor (v0.1 scaffold)

## Recommended path: host it online (works on any phone/laptop, zero installs)

This is the fix for "no admin rights to run Node locally" — the server runs on
a free hosting service instead of your computer, and every device just opens
a normal web link. Everything below happens in a browser; nothing to install
on your Windows machine.

**Trade-offs to know upfront:** the free hosting tier sleeps after 15 minutes
idle (next question after a gap takes ~30-60 seconds to wake up), and the
Google Drive backup connection needs reconnecting occasionally since it
doesn't persist through that sleep — the core tutoring/grading isn't affected.

1. **Put the code on GitHub** (no `git` command needed — browser upload works):
   - Create a free account at github.com if you don't have one.
   - Click **New repository**, name it e.g. `notebook-tutor`, keep it Private, create it.
   - Click **uploading an existing file**, drag in everything from this
     package *except* `backend/node_modules` and `backend/data` (there
     shouldn't be either in this zip), commit.
2. **Deploy on Render** (free, no credit card):
   - Sign up at render.com, connect your GitHub account.
   - **New** → **Web Service** → pick your `notebook-tutor` repo.
   - Root directory: `backend`. Build command: `npm install`. Start command: `npm start`.
   - Under **Environment**, add `GEMINI_API_KEY` (paste your key as the value)
     — this replaces the `.env` file entirely, done through a form field.
   - Click **Create Web Service**. After a few minutes you'll get a URL like
     `https://notebook-tutor.onrender.com`.
3. **Use it from any phone:** open that URL in the phone's browser. On
   Android Chrome or iPhone Safari, use the browser menu → **Add to Home
   Screen** — it now sits on the home screen with a proper icon, opening
   full-screen like an app, no browser chrome.
4. **If you set up Google Drive backup**, update `GOOGLE_REDIRECT_URI` in
   Render's environment variables to `https://<your-app>.onrender.com/api/drive/oauth2callback`
   and update the same redirect URI in Google Cloud Console's OAuth client settings.

## Alternative: run it locally (needs Node.js + admin rights on that machine)

**For parents — no typing required:**
1. Unzip the folder.
2. Windows: double-click **`Start Notebook (Windows).bat`**
   Mac: double-click **`Start Notebook (Mac or Linux).command`**
   (Mac first-time only: right-click it → Open, since it's not from the App
   Store — macOS asks once, then remembers.)
3. First time only, it'll ask you to paste a Gemini API key (get a free one at
   https://aistudio.google.com/apikey) — paste it in and press Enter.
4. It opens your browser to the app automatically. Keep that small window
   open in the background while your child is using it; closing it stops
   the app.

That's it — no `npm`, no terminal commands, nothing to run again after the
first time except double-clicking the same file.

**For anyone comfortable with a terminal** (equivalent, manual version):
```
cd kid-tutor
./start.sh
```

Either way, once running, check your browser's address bar says
`http://localhost:3000` — **not** `file:///Users/.../index.html`. If you see
`file://`, that's a sign it wasn't started properly: close the tab and use
one of the two options above instead.

If it's still not loading, the terminal window that opened behind the
browser now prints whether it **FOUND** or is **MISSING** the app's files
right after "running on port 3000" — that pinpoints folder-structure issues
immediately.

---

Hybrid architecture: OCR and voice capture happen on-device (Tesseract.js, Web
Speech API). Only extracted text — never images, never audio, never a child's
name — goes to the backend, which is the only thing holding the Gemini API key.

## Structure
```
backend/          Express server, Gemini proxy, model routing, IST-only logging
  server.js        API routes: /api/generate-questions, /api/grade
  gemini.js         The actual Gemini HTTP call
  time.js            IST timestamp helper (no UTC, no server locale)
frontend/          Static site served by the backend
  index.html          Profile setup + kid learn/answer flow
  app.js               OCR, voice capture, quiz rendering, grading calls
  storage.js           IndexedDB — all profile/progress data stays on-device
  syllabus.js           Reads config/syllabus, drives board/grade/subject dropdowns
config/syllabus/    Board-agnostic syllabus config — this is what you extend
  sample.json          Template with one dummy chapter per board, Grade 5, Maths
```

## Run it
```
cd backend
cp .env.example .env        # fill in your Gemini API key
npm install
npm start
```
Then open `http://localhost:3000`.

## What's real vs what's a placeholder
- **Real and working:** profile creation, IndexedDB storage, OCR (chapter + answer
  images), voice capture, question generation call, grading call with
  objective/subjective model routing, the "needs parent review" flag on every
  subjective grade, IST-only timestamps, free-tier rate-limit queue.
- **Placeholder, needs your input:** `config/syllabus/sample.json` has one dummy
  chapter per board. Populating real Maharashtra State Board / CBSE / ICSE
  chapters across Grades 1–10 and all subjects is content work, not code — the
  engine reads whatever tree you give it.

## Standing decisions baked into this build (from our conversation)
1. **Free tier, but PII-light.** Profiles use a pseudonymous ID (`kid_...`), not
   the child's name, as the thing that would ever travel anywhere. Names stay
   in IndexedDB, on-device only.
2. **Subjective answers are never auto-final.** They always come back with
   `needsHumanReview: true` and render with a "Awaiting parent review" badge —
   this is the confidence-based escalation we agreed on, not a silent grade.
3. **Model routing by task, not one model for everything:** `gemini-2.0-flash-lite`
   for objective grading, `gemini-2.5-flash` for question generation,
   `gemini-2.5-pro` for subjective grading — matches the cost/accuracy tiering
   from the earlier cost comparison.
4. **Rate-limit queue** in `server.js` serializes Gemini calls with a ~4.2s gap
   to stay under free-tier RPM limits. If you hit 429s anyway, this is the
   first thing to widen.

## Google Drive backup (new)
- Scope is `drive.file` only — the app can see/manage only the "Notebook
  Backups" folder it creates, nothing else in your Drive.
- Setup: in Google Cloud Console, create an OAuth Client ID (type: Web
  application), add `http://localhost:3000/api/drive/oauth2callback` as an
  authorized redirect URI, and put the client ID/secret in `.env`.
- Go to **Progress & backup** in the app, click **Connect Google Drive**, then
  set retention days and click **Back up now**. Every backup run also deletes
  any backup file older than your retention setting.
- What's backed up: full profile data (names, board/grade) and every attempt
  (question, your child's answer text, marks, feedback) — this is more than
  what goes to Gemini during grading, because it's going to *your own* Drive,
  not a third-party model. If you'd rather back up only pseudonymous IDs and
  scores, that's a small change to `exportAllData()` in `frontend/drive.js`.
- Backup currently runs on-demand (button press), not on a timer — wiring it
  to a daily cron/scheduled trigger is a small follow-up if you want it automatic.

## Known gaps to decide next
- Syllabus content for Grades 1–10 × 3 boards × subjects (biggest remaining task).
- Whether to move to a paid Gemini key before real student data flows through it.
- Device testing on lower-end Android tablets — the OCR/voice pieces are
  lightweight, but worth confirming in practice.
