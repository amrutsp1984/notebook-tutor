// drive.js (frontend)
// UI + calls for the Drive backup panel. Actual OAuth and API calls happen
// server-side (backend/drive.js) — this file only triggers them and shows status.

const DriveUI = (() => {
  async function status() {
    return fetch("/api/drive/status").then((r) => r.json());
  }

  async function refreshPanel() {
    const statusLine = document.getElementById("drive-status-line");
    const connectBtn = document.getElementById("drive-connect-btn");
    const controls = document.getElementById("drive-controls");
    const lastBackup = document.getElementById("drive-last-backup");
    const retentionInput = document.getElementById("drive-retention");

    const s = await status();

    if (s.connected) {
      statusLine.textContent = "Connected to Google Drive.";
      connectBtn.hidden = true;
      controls.hidden = false;
      retentionInput.value = s.retentionDays || 30;
      lastBackup.textContent = s.lastBackupAtIST ? `Last backup: ${s.lastBackupAtIST}` : "No backup taken yet.";
    } else {
      statusLine.textContent = "Not connected. Backups stay only on this device until you connect.";
      connectBtn.hidden = false;
      controls.hidden = true;
    }
  }

  async function connect() {
    const { url, error } = await fetch("/api/drive/auth-url").then((r) => r.json());
    if (error) return alert(error);
    window.location.href = url; // full-page redirect through Google's consent screen
  }

  async function saveRetention(days) {
    return fetch("/api/drive/retention", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ retentionDays: days }),
    }).then((r) => r.json());
  }

  async function exportAllData() {
    const profiles = await Store.getProfiles();
    const attemptsByProfile = {};
    for (const p of profiles) {
      attemptsByProfile[p.id] = await Store.getAttemptsForProfile(p.id);
    }
    return { exportedAtIST: nowISTClient(), profiles, attemptsByProfile };
  }

  async function backupNow() {
    const data = await exportAllData();
    return fetch("/api/drive/backup-now", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
    }).then((r) => r.json());
  }

  return { refreshPanel, connect, saveRetention, backupNow };
})();
