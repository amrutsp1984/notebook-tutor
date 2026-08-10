// drive.js
// Google Drive backup, restricted to the drive.file scope: this app can only
// see/manage files IT creates, never the parent's wider Drive contents.

const { google } = require("googleapis");
const { getTokens, saveTokens, getSettings, saveSettings } = require("./driveStore");
const { nowIST } = require("./time");

const SCOPES = ["https://www.googleapis.com/auth/drive.file"];
const BACKUP_FOLDER_NAME = "Notebook Backups";

function getOAuthClient() {
  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
  const tokens = getTokens();
  if (tokens) client.setCredentials(tokens);
  // Persist refreshed access tokens automatically so we don't lose the connection.
  client.on("tokens", (newTokens) => {
    const merged = { ...(getTokens() || {}), ...newTokens };
    saveTokens(merged);
  });
  return client;
}

function isConnected() {
  const tokens = getTokens();
  return !!(tokens && (tokens.refresh_token || tokens.access_token));
}

function getAuthUrl() {
  const client = getOAuthClient();
  return client.generateAuthUrl({
    access_type: "offline", // needed to get a refresh_token for unattended daily backups
    prompt: "consent",
    scope: SCOPES,
  });
}

async function handleOAuthCallback(code) {
  const client = getOAuthClient();
  const { tokens } = await client.getToken(code);
  saveTokens(tokens);
  return true;
}

async function ensureBackupFolder() {
  const settings = getSettings();
  if (settings.folderId) return settings.folderId;

  const client = getOAuthClient();
  const drive = google.drive({ version: "v3", auth: client });

  const existing = await drive.files.list({
    q: `name='${BACKUP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id, name)",
  });

  let folderId;
  if (existing.data.files && existing.data.files.length > 0) {
    folderId = existing.data.files[0].id;
  } else {
    const created = await drive.files.create({
      requestBody: { name: BACKUP_FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" },
      fields: "id",
    });
    folderId = created.data.id;
  }

  saveSettings({ folderId });
  return folderId;
}

async function backupNow(jsonData) {
  const client = getOAuthClient();
  const drive = google.drive({ version: "v3", auth: client });
  const folderId = await ensureBackupFolder();

  const stamp = nowIST().replace(/[: ]/g, "-");
  const fileName = `backup-${stamp}.json`;

  await drive.files.create({
    requestBody: { name: fileName, parents: [folderId] },
    media: { mimeType: "application/json", body: JSON.stringify(jsonData) },
    fields: "id, name, createdTime",
  });

  await pruneOldBackups(drive, folderId);

  saveSettings({ lastBackupAtIST: nowIST() });
  return { fileName, backedUpAtIST: nowIST() };
}

async function pruneOldBackups(drive, folderId) {
  const { retentionDays } = getSettings();
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;

  const res = await drive.files.list({
    q: `'${folderId}' in parents and trashed=false`,
    fields: "files(id, name, createdTime)",
  });

  const toDelete = (res.data.files || []).filter((f) => new Date(f.createdTime).getTime() < cutoff);
  for (const f of toDelete) {
    await drive.files.delete({ fileId: f.id });
  }
  return toDelete.length;
}

module.exports = { isConnected, getAuthUrl, handleOAuthCallback, backupNow, getSettings, saveSettings };
