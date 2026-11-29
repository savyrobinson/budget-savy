"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { GROUPS, TEMPLATE } from "@/lib/budget";

// First-time setup: start from a list of common categories, rename them and
// type in your monthly amounts. Everything can be changed later in Settings.
export default function CategorySetup({ userId, onDone, error: loadError }) {
  const [rows, setRows] = useState(() =>
    TEMPLATE.map(([name, grp, type, noteRequired], i) => ({ key: i, name, grp, type, note_required: !!noteRequired, budget: "", keep: true }))
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const set = (key, patch) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function save() {
    setBusy(true); setError("");
    const list = rows.filter((r) => r.keep && r.name.trim()).map((r, i) => ({
      user_id: userId, name: r.name.trim(), grp: r.grp, type: r.type, note_required: r.note_required,
      budget: Number(r.budget) || 0, sort: i,
    }));
    const { error } = await supabase.from("categories").insert(list);
    setBusy(false);
    if (error) return setError(error.message.includes("categories") ? `${error.message}. Did you run supabase/updates/002-categories.sql?` : error.message);
    onDone();
  }

  return (
    <main className="wrap">
      <h1>Set up your budget</h1>
      <p className="muted sm" style={{ margin: 0 }}>
        Rename these to match your budget, type in each monthly amount, and uncheck any you don&apos;t need.
        You can add more and change everything later in Settings.
      </p>
      {(error || loadError) && <div className="err">{error || loadError}</div>}
      {GROUPS.map((g) => (
        <div className="card" key={g.id}>
          <h2>{g.label}</h2>
          {rows.filter((r) => r.grp === g.id).map((r) => (
            <div className="setrow" key={r.key}>
              <input type="checkbox" checked={r.keep} onChange={(e) => set(r.key, { keep: e.target.checked })} aria-label={`Keep ${r.name}`} />
              <input type="text" value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} aria-label="Category name" disabled={!r.keep} />
              <div className="moneyin"><span>$</span>
                <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" value={r.budget}
                  onChange={(e) => set(r.key, { budget: e.target.value })} aria-label={`${r.name} monthly amount`} disabled={!r.keep} /></div>
            </div>
          ))}
          <button type="button" className="linkbtn" style={{ justifySelf: "start" }}
            onClick={() => setRows((r) => [...r, { key: Date.now(), name: "", grp: g.id, type: g.id === "income" ? "income" : "other", note_required: false, budget: "", keep: true }])}>
            + Add a category
          </button>
        </div>
      ))}
      <button className="btn primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save my budget"}</button>
    </main>
  );
}
