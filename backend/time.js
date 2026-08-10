// time.js
// Standing rule for this project: IST-only timestamps everywhere. No UTC, no
// Date.toLocaleString() relying on server locale. Always compute IST explicitly.

function nowIST() {
  const IST_OFFSET_MIN = 5 * 60 + 30; // UTC+5:30
  const now = new Date();
  // Build from UTC epoch + offset, independent of server's local timezone setting
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const istDate = new Date(utcMs + IST_OFFSET_MIN * 60000);

  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = istDate.getFullYear();
  const mm = pad(istDate.getMonth() + 1);
  const dd = pad(istDate.getDate());
  const hh = pad(istDate.getHours());
  const min = pad(istDate.getMinutes());
  const ss = pad(istDate.getSeconds());

  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss} IST`;
}

module.exports = { nowIST };
