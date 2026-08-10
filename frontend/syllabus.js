// syllabus.js
// Loads config/syllabus/sample.json and exposes helpers. This is the layer that
// makes the system "board-agnostic" — swap or extend the JSON, nothing else changes.

const Syllabus = (() => {
  let data = null;

  async function load() {
    if (data) return data;
    const res = await fetch("/config/syllabus/sample.json");
    if (!res.ok) {
      const body = await res.text().catch(() => "(no body)");
      throw new Error(`Fetch failed: HTTP ${res.status} ${res.statusText} — response: ${body.slice(0, 200)}`);
    }
    try {
      data = await res.json();
    } catch (e) {
      throw new Error(`Response wasn't valid JSON: ${e.message}`);
    }
    return data;
  }

  function boards(d) {
    return Object.entries(d.boards).map(([id, b]) => ({ id, label: b.label }));
  }

  function grades(d, boardId) {
    return Object.keys(d.boards[boardId]?.grades || {});
  }

  function subjects(d, boardId, grade) {
    return Object.keys(d.boards[boardId]?.grades?.[grade]?.subjects || {});
  }

  return { load, boards, grades, subjects };
})();
