"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { pushSupported, isHomeScreenApp, currentSubscription, turnOn, turnOff } from "@/lib/pushClient";
import { lockSupported, lockSettings, enableLock, disableLock, setLockAfter } from "@/lib/lock";

export function NotificationSettings({ api, session, flash, setError }) {
  const [state, setState] = useState("checking"); // checking | unsupported | notinstalled | off | on | blocked
  const [prefs, setPrefs] = useState({ notify_purchases: true, review_reminder: true });
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (!pushSupported()) return setState(isHomeScreenApp() ? "unsupported" : "notinstalled");
    if (Notification.permission === "denied") return setState("blocked");
    setState((await currentSubscription()) ? "on" : "off");
  }
  useEffect(() => {
    refresh();
    supabase.from("user_settings").select("*").eq("user_id", session.user.id).maybeSingle()
      .then(({ data }) => data && setPrefs(data));
  }, [session]);

  async function savePref(patch) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    const { error } = await supabase.from("user_settings").upsert({ user_id: session.user.id, ...patch }, { onConflict: "user_id" });
    if (error) setError(error.message);
  }
  async function on() {
    setBusy(true); setError("");
    try { await turnOn(api); flash("Notifications are on"); } catch (e) { setError(e.message); }
    await refresh(); setBusy(false);
  }
  async function off() {
    setBusy(true);
    try { await turnOff(api); flash("Notifications off on this phone"); } catch (e) { setError(e.message); }
    await refresh(); setBusy(false);
  }
  async function test() {
    setBusy(true);
    try { const r = await api("/api/push/test"); flash(r.sent ? "Test sent. Check your notifications." : "No phones are set up yet"); }
    catch (e) { setError(e.message); }
    setBusy(false);
  }

  return (
    <section className="card" id="sec-notif">
      <h2>Notifications</h2>
      {state === "notinstalled" && <span className="sm muted">Open Budget Savy from its Home Screen icon (not in Safari) to turn on notifications.</span>}
      {state === "unsupported" && <span className="sm muted">This phone can&apos;t get notifications from web apps. iPhones need iOS 16.4 or newer.</span>}
      {state === "blocked" && <span className="sm muted">Notifications are blocked. Turn them on in iPhone Settings → Notifications → Budget Savy, then come back here.</span>}
      {(state === "off" || state === "on") && (
        <>
          <div className="status"><span className={`dot ${state === "on" ? "on" : ""}`} />{state === "on" ? "On for this phone" : "Off for this phone"}</div>
          <div className="btns">
            {state === "off"
              ? <button className="btn primary" onClick={on} disabled={busy}>Turn on notifications</button>
              : <><button className="btn" onClick={test} disabled={busy}>Send a test</button>
                  <button className="linkbtn" onClick={off} disabled={busy}>Turn off on this phone</button></>}
          </div>
        </>
      )}
      <label className="toggle"><span>New purchases<small>A notification for each purchase so you can review it right away</small></span>
        <input type="checkbox" checked={prefs.notify_purchases} onChange={(e) => savePref({ notify_purchases: e.target.checked })} /></label>
      <label className="toggle"><span>Daily review reminder<small>Around 6 pm, if purchases are still waiting for review</small></span>
        <input type="checkbox" checked={prefs.review_reminder} onChange={(e) => savePref({ review_reminder: e.target.checked })} /></label>
    </section>
  );
}

export function LockSetting({ session, flash, setError }) {
  const [supported, setSupported] = useState(null);
  const [lock, setLock] = useState(() => lockSettings());
  useEffect(() => { lockSupported().then(setSupported); }, []);

  async function toggle(on) {
    setError("");
    if (!on) { disableLock(); setLock(null); return flash("Face ID lock off"); }
    try { await enableLock(session.user.email, 1); setLock(lockSettings()); flash("Face ID lock on"); }
    catch (_) { setError("Face ID lock wasn't turned on. If your iPhone asked to save a passkey, choose Continue/Save."); }
  }

  return (
    <section className="card" id="sec-lock">
      <h2>Face ID lock</h2>
      {supported === false && <span className="sm muted">Face ID isn&apos;t available here. Open the app from your iPhone&apos;s Home Screen.</span>}
      {supported && (
        <>
          <label className="toggle"><span>Lock with Face ID<small>Asks for Face ID when you open the app</small></span>
            <input type="checkbox" checked={!!lock} onChange={(e) => toggle(e.target.checked)} /></label>
          {lock && (
            <div className="field"><label htmlFor="lockAfter">Lock again after</label>
              <select id="lockAfter" value={lock.after ?? 1} onChange={(e) => { setLockAfter(Number(e.target.value)); setLock(lockSettings()); }}>
                <option value={0}>Right away</option><option value={1}>1 minute away</option><option value={5}>5 minutes away</option><option value={15}>15 minutes away</option>
              </select></div>
          )}
          <span className="sm muted">Turning it on saves a passkey for Budget Savy on this iPhone. If it asks, tap Continue.</span>
        </>
      )}
    </section>
  );
}
