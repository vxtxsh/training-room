// ============================================================================
// Supabase integration for the Training Room Allocation System
//
// What this file does:
//   1. Connects to Supabase using window.SUPABASE_URL / window.SUPABASE_ANON_KEY
//   2. On page load:
//        - fetches all rows from `rooms` and replaces the in-memory `allData`
//        - if the table is empty and SUPABASE_SEED_ON_EMPTY is true, it pushes
//          the bundled RAW array into Supabase as the initial seed
//   3. Wraps the app's existing saveEntry() and deleteSelected() functions so
//        every add / edit / delete is also persisted to Supabase
//
// The wrap-after-load pattern means we don't have to touch any of the existing
// 4000+ lines of UI code. The app continues to work exactly as before; this
// file just keeps Supabase in sync.
// ============================================================================
(function () {
  "use strict";

  if (!window.supabase || !window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) {
    console.error("[Supabase] SDK or config missing — app will run in offline mode.");
    return;
  }
  if (window.SUPABASE_URL.includes("YOUR-PROJECT-REF")) {
    console.warn("[Supabase] Config still contains placeholder values. Update supabase-config.js.");
  }

  const sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  window.sb = sb;

  // ── field name mapping: JS (camelCase) <-> Postgres (snake_case) ──────────
  const JS_TO_DB = {
    location: "location", facility: "facility", building: "building",
    floor: "floor", wing: "wing", room: "room",
    type: "type", typeStd: "type_std",
    seats: "seats", seatsEx: "seats_ex", status: "status", intern: "intern",
    cohort: "cohort", cohort2: "cohort2", cohort3: "cohort3", cohort4: "cohort4",
    count: "count", graduated: "graduated", exit: "exit_count",
    util: "util", utilSlab: "util_slab", utilRag: "util_rag",
    track: "track", startDate: "start_date", endDate: "end_date", coach: "coach",
    sl: "sl", practice: "practice", trName: "tr_name",
    comments: "comments", smTeam: "sm_team",
    availability: "availability", capacity: "capacity",
  };
  const DB_TO_JS = Object.fromEntries(Object.entries(JS_TO_DB).map(([k, v]) => [v, k]));

  function toDb(jsRow) {
    const out = {};
    for (const k of Object.keys(jsRow)) {
      if (k === "id") continue;             // server-managed
      const dbKey = JS_TO_DB[k];
      if (dbKey) out[dbKey] = jsRow[k];
    }
    return out;
  }
  function fromDb(dbRow) {
    const out = { id: dbRow.id };
    for (const k of Object.keys(dbRow)) {
      const jsKey = DB_TO_JS[k];
      if (jsKey) out[jsKey] = dbRow[k] ?? "";
    }
    // make sure every field the UI reads is at least present
    for (const jsKey of Object.keys(JS_TO_DB)) if (!(jsKey in out)) out[jsKey] = "";
    return out;
  }

  // ── helpers ──────────────────────────────────────────────────────────────
  function tellUser(msg, type) {
    if (typeof showToast === "function") showToast(msg, type);
    else console.log("[Supabase]", msg);
  }

  async function loadAll() {
    const { data, error } = await sb.from("rooms").select("*").order("id", { ascending: true });
    if (error) throw error;
    return data.map(fromDb);
  }

  async function seedFromRaw() {
    if (!window.SUPABASE_SEED_ON_EMPTY) return [];
    if (typeof RAW === "undefined" || !Array.isArray(RAW) || RAW.length === 0) return [];
    console.log(`[Supabase] Seeding ${RAW.length} rows from RAW…`);
    const payload = RAW.map(toDb);
    // batch in chunks of 200 to stay well under request size limits
    const inserted = [];
    for (let i = 0; i < payload.length; i += 200) {
      const chunk = payload.slice(i, i + 200);
      const { data, error } = await sb.from("rooms").insert(chunk).select("*");
      if (error) throw error;
      inserted.push(...data);
    }
    return inserted.map(fromDb);
  }

  async function upsertOne(jsRow) {
    // The UI assigns its own integer IDs sequentially. When we add a brand-new
    // row we let Postgres pick the id; when we edit, we update by the db id
    // we already know. We track which UI ids map to db ids in __dbIdByUi.
    const dbBody = toDb(jsRow);
    const existingDbId = window.__dbIdByUi.get(jsRow.id);
    if (existingDbId) {
      const { data, error } = await sb.from("rooms").update(dbBody).eq("id", existingDbId).select("*").single();
      if (error) throw error;
      return data;
    } else {
      const { data, error } = await sb.from("rooms").insert(dbBody).select("*").single();
      if (error) throw error;
      window.__dbIdByUi.set(jsRow.id, data.id);
      return data;
    }
  }

  async function deleteMany(uiIds) {
    const dbIds = uiIds.map((uid) => window.__dbIdByUi.get(uid)).filter(Boolean);
    if (!dbIds.length) return;
    const { error } = await sb.from("rooms").delete().in("id", dbIds);
    if (error) throw error;
    uiIds.forEach((uid) => window.__dbIdByUi.delete(uid));
  }

  // ── wire everything up after the page's own script has run ───────────────
  window.addEventListener("load", async () => {
    // wait one tick so the page's own DOMContentLoaded handlers have finished
    await new Promise((r) => setTimeout(r, 0));

    window.__dbIdByUi = new Map();   // ui id (0,1,2,…) -> postgres id

    let rows;
    try {
      rows = await loadAll();
      if (rows.length === 0) {
        const seeded = await seedFromRaw();
        if (seeded.length) {
          rows = seeded;
          tellUser(`Seeded ${seeded.length} rooms into Supabase`, "success");
        }
      } else {
        tellUser(`Loaded ${rows.length} rooms from Supabase`, "success");
      }
    } catch (e) {
      console.error("[Supabase] load failed:", e);
      tellUser("⚠️ Could not reach Supabase — using local data", "error");
      return;     // leave the bundled RAW data in place
    }

    // re-index UI ids 0..n-1 and remember the mapping to the real db ids
    rows.forEach((r, i) => {
      window.__dbIdByUi.set(i, r.id);
      r.id = i;
    });

    // replace the in-memory store with what Supabase returned
    window.allData      = rows;
    window.tableData    = [...rows];
    window.currentDashData = [];

    // re-render whatever tab is active
    try {
      if (typeof renderDashboard === "function") renderDashboard(window.allData);
      if (typeof applyAdvSearch === "function") applyAdvSearch();
    } catch (e) { console.error("[Supabase] re-render failed:", e); }

    // ── wrap saveEntry so adds/edits persist ───────────────────────────────
    const _saveEntry = window.saveEntry;
    if (typeof _saveEntry === "function") {
      window.saveEntry = function patchedSaveEntry() {
        const wasNew = window.currentEditId === null;
        const editingId = window.currentEditId;
        _saveEntry.apply(this, arguments);
        // After the original runs, the new/updated row is in allData. Find it.
        let row;
        if (wasNew) {
          row = window.allData[window.allData.length - 1];
        } else {
          row = window.allData.find((r) => r.id === editingId);
        }
        if (!row) return;
        upsertOne(row).catch((e) => {
          console.error("[Supabase] save failed:", e);
          tellUser("⚠️ Supabase save failed — change is local only", "error");
        });
      };
    }

    // ── wrap deleteSelected so removals persist ────────────────────────────
    const _deleteSelected = window.deleteSelected;
    if (typeof _deleteSelected === "function") {
      window.deleteSelected = function patchedDeleteSelected() {
        const ids = Array.from(window.selectedIds || []);
        if (!ids.length) return _deleteSelected.apply(this, arguments);
        if (!confirm(`⚠️ Delete ${ids.length} selected entr${ids.length === 1 ? "y" : "ies"}? This cannot be undone.`)) return;

        // Run the deletion logic inline (the original asks its own confirm too,
        // so we can't simply delegate). This mirrors what the original does.
        const oldIds = ids.slice();
        window.allData = window.allData.filter((r) => !window.selectedIds.has(r.id));

        // rebuild the ui-id -> db-id map after re-indexing
        const newMap = new Map();
        window.allData.forEach((r, i) => {
          const dbId = window.__dbIdByUi.get(r.id);
          if (dbId) newMap.set(i, dbId);
          r.id = i;
        });
        window.__dbIdByUi = newMap;

        if (typeof clearAllSelections === "function") clearAllSelections();
        if (typeof applyAdvSearch     === "function") applyAdvSearch();
        tellUser(`🗑️ ${oldIds.length} entr${oldIds.length === 1 ? "y" : "ies"} deleted`);
        if (document.getElementById("panel-dashboard")?.classList.contains("active")
            && typeof resetDashSearch === "function") resetDashSearch();

        deleteMany(oldIds).catch((e) => {
          console.error("[Supabase] delete failed:", e);
          tellUser("⚠️ Supabase delete failed — refresh to resync", "error");
        });
      };
    }
  });
})();
