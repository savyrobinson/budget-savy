"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { shiftMonth, thisMonth, needsReview } from "@/lib/budget";
import BudgetTab from "./BudgetTab";
import ActivityTab from "./ActivityTab";
import AccountsTab from "./AccountsTab";
import SettingsTab from "./SettingsTab";
import GoalsTab from "./GoalsTab";
import { matchMoves, rolloversFor } from "@/lib/goals";
import CategorySetup from "./CategorySetup";
import TxSheet from "./TxSheet";
import AddSheet from "./AddSheet";
import LockScreen from "./LockScreen";
import { registerWorker } from "@/lib/pushClient";
import { lockSettings } from "@/lib/lock";
import { isFundBill, fundRole, addMonths, PERIOD } from "@/lib/bills";

const TABS = [
  ["budget", "Budget"],
  ["activity", "Activity"],
  ["accounts", "Accounts"],
  ["goals", "Goals"],
  ["settings", "Settings"],
];

// Reads every row of a table in pages (Supabase returns at most 1,000 at a time).
async function readAll(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

export default function AppShell({ session, plaidEnv }) {
  const [tab, setTab] = useState("budget");
  const [cats, setCats] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [tx, setTx] = useState([]);
  const [goals, setGoals] = useState([]);
  const [moves, setMoves] = useState([]);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [openTx, setOpenTx] = useState(null);   // id of the purchase being reviewed
  const [addOpen, setAddOpen] = useState(null); // null = closed, {} = new, {edit: tx} = editing
  const [locked, setLocked] = useState(() => !!lockSettings());
  const [goTo, setGoTo] = useState(null);         // {tx, tab} from a tapped notification

  // Notifications: get the background helper running, and open the purchase a
  // tapped notification points to.
  useEffect(() => {
    registerWorker();
    const read = (href) => {
      const u = new URL(href, window.location.origin);
      const t = u.searchParams.get("tx"), tb = u.searchParams.get("tab");
      if (t || tb) setGoTo({ tx: t, tab: tb || (t ? "activity" : null) });
    };
    read(window.location.href);
    if (window.location.search) window.history.replaceState(null, "", "/");
    const onMsg = (e) => { if (e.data?.type === "open") read(e.data.url); };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, []);

  // Face ID lock: lock again when you come back after the chosen number of minutes.
  useEffect(() => {
    let hiddenAt = null;
    const onVis = () => {
      const s = lockSettings();
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (s && hiddenAt && Date.now() - hiddenAt >= (s.after ?? 1) * 60e3) setLocked(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const api = useCallback(async (path, body) => {
    const r = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
    return j;
  }, [session]);

  const load = useCallback(async () => {
    try {
      const since = `${shiftMonth(thisMonth(), -12)}-01`;
      const [c, a, t, g, m] = await Promise.all([
        readAll(() => supabase.from("categories").select("*").order("sort").order("created_at")),
        readAll(() => supabase.from("accounts").select("*").order("type")),
        readAll(() => supabase.from("transactions").select("*").gte("date", since).order("date", { ascending: false }).order("id")),
        readAll(() => supabase.from("goals").select("*").order("sort").order("created_at")),
        readAll(() => supabase.from("money_moves").select("*").gte("month", shiftMonth(thisMonth(), -13)).order("decided_at")),
      ]);
      // Planned money moves: check them off when the bank shows a matching transfer.
      for (const { move, tx: hit } of matchMoves(m, t, c)) {
        move.status = "done"; move.tx_id = hit.id; hit.goal_id = move.goal_id; hit.category = hit.category || "transfer"; hit.reviewed = true;
        await supabase.from("money_moves").update({ status: "done", tx_id: hit.id }).eq("id", move.id);
        await supabase.from("transactions").update({ goal_id: move.goal_id, category: hit.category, reviewed: true }).eq("id", hit.id);
      }
      setCats(c); setAccounts(a); setTx(t); setGoals(g); setMoves(m); setError("");
    } catch (e) { setError(e.message); setCats((x) => x ?? []); }
  }, []);

  // Load, then quietly pull anything new from the bank each time the app opens.
  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      supabase.from("user_settings").upsert({ user_id: session.user.id, timezone: tz }, { onConflict: "user_id" }).then(() => {});
    } catch (_) {}
    load().then(() => api("/api/plaid/sync").then((r) => { if (r.added || r.modified || r.removed) load(); }).catch(() => {}));
  }, [load, api]);

  const flash = useCallback((m) => { setToast(m); clearTimeout(window.__t); window.__t = setTimeout(() => setToast(""), 2200); }, []);

  useEffect(() => {
    if (!goTo || cats === null) return;
    if (goTo.tab) setTab(goTo.tab);
    if (goTo.tx) { if (tx.some((t) => t.id === goTo.tx)) setOpenTx(goTo.tx); else load().then(() => setOpenTx(goTo.tx)); }
    setGoTo(null);
  }, [goTo, cats, tx, load]);

  const reviewCount = useMemo(() => (cats ? tx.filter((t) => needsReview(t, cats)).length : 0), [tx, cats]);

  // Save changes to one transaction, update the screen right away.
  const saveTx = useCallback(async (id, patch) => {
    const before = tx.find((t) => t.id === id);
    setTx((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    const { error } = await supabase.from("transactions").update(patch).eq("id", id);
    if (error) { setError(error.message); load(); return; }
    // Paid a yearly / 6-month bill? Move its due date to the next one.
    const t = { ...before, ...patch };
    const c = cats?.find((x) => x.id === t.category);
    const alreadyCounted = before?.reviewed && before.category === t.category && fundRole(before) === "bill_paid";
    if (isFundBill(c) && fundRole(t) === "bill_paid" && !alreadyCounted && c.due_date && c.due_date <= addMonths(t.date, 2)) {
      const next = addMonths(c.due_date, PERIOD[c.freq]);
      setCats((l) => l.map((x) => (x.id === c.id ? { ...x, due_date: next } : x)));
      await supabase.from("categories").update({ due_date: next }).eq("id", c.id);
    }
  }, [load, tx, cats]);

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;
  if (cats === null) return <main className="wrap"><p className="muted">Loading…</p></main>;
  if (!cats.length) return <CategorySetup userId={session.user.id} onDone={load} error={error} />;

  const rollovers = rolloversFor(moves, thisMonth());
  const ctx = { cats, accounts, tx, api, load, saveTx, flash, setError, openTx: setOpenTx, openAdd: setAddOpen, plaidEnv, session, setCats, goals, setGoals, moves, rollovers };
  const current = tx.find((t) => t.id === openTx);

  return (
    <>
      <main className="wrap withnav">
        {plaidEnv === "sandbox" && <div className="banner sm">Test mode: bank data is fake (Plaid Sandbox).</div>}
        {error && <div className="err">{error}</div>}
        {tab === "budget" && <BudgetTab {...ctx} reviewCount={reviewCount} goActivity={() => setTab("activity")} />}
        {tab === "activity" && <ActivityTab {...ctx} />}
        {tab === "accounts" && <AccountsTab {...ctx} />}
        {tab === "goals" && <GoalsTab {...ctx} />}
        {tab === "settings" && <SettingsTab {...ctx} />}
      </main>

      <nav className="tabs" aria-label="Pages">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); window.scrollTo(0, 0); }}>
            {label}{id === "activity" && reviewCount > 0 && <span className="badge">{reviewCount}</span>}
          </button>
        ))}
      </nav>

      {current && <TxSheet {...ctx} t={current} onClose={() => setOpenTx(null)} />}
      {addOpen && <AddSheet {...ctx} edit={addOpen.edit} onClose={() => setAddOpen(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
