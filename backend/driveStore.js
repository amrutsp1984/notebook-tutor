// driveStore.js
// Simple file-backed state for a single-family deployment. If this ever becomes
// multi-tenant, swap this for a real per-family record — the interface stays the same.

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const TOKENS_PATH = path.join(DATA_DIR, "drive-tokens.json");
const SETTINGS_PATH = path.join(DATA_DIR, "drive-settings.json");

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(p, obj) {
  ensureDir();
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

function getTokens() {
  return readJson(TOKENS_PATH, null);
}
function saveTokens(tokens) {
  writeJson(TOKENS_PATH, tokens);
}

function getSettings() {
  return readJson(SETTINGS_PATH, { retentionDays: 30, folderId: null, lastBackupAtIST: null });
}
function saveSettings(settings) {
  writeJson(SETTINGS_PATH, { ...getSettings(), ...settings });
}

module.exports = { getTokens, saveTokens, getSettings, saveSettings };
