"use client";
import { useEffect, useRef, useState } from "react";
import { unlock, disableLock } from "@/lib/lock";
import { supabase } from "@/lib/supabaseBrowser";

export default function LockScreen({ onUnlock }) {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(auto = false) {
    setBusy(true); setMsg("");
    try { await unlock(); onUnlock(); }
    catch (_) { if (!auto) setMsg("Face ID didn't go through. Try again, or sign out and sign back in with your password."); }
    setBusy(false);
  }
  // Ask right away when the app opens. If the iPhone wants a tap first, the button is there.
  const tried = useRef(false);
  useEffect(() => { if (!tried.current) { tried.current = true; go(true); } }, []);
  return (
    <main className="lock">
      <div className="lockin">
        <div className="lockico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M9 9v1M15 9v1M12 9v4h-1M9 16c1.5 1 4.5 1 6 0"/></svg>
        </div>
        <h1>Budget Savy</h1>
        <p className="muted">Locked</p>
        <button className="btn primary" onClick={() => go()} disabled={busy}>{busy ? "Checking…" : "Unlock with Face ID"}</button>
        {msg && <p className="sm">{msg}</p>}
        {msg && <button className="linkbtn" onClick={async () => { disableLock(); await supabase.auth.signOut(); onUnlock(); }}>Sign out</button>}
      </div>
    </main>
  );
}
