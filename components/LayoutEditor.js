"use client";
import { useRef, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { LAYOUT, PAGE_LABEL, layoutOrder, isDefault } from "@/lib/layout";

// Saves a page's section order to your account.
export async function saveLayout({ page, order, settings, setSettings, session, setError }) {
  const layout = { ...(settings.layout || {}), [page]: order };
  setSettings((s) => ({ ...s, layout }));
  const { error } = await supabase.from("user_settings").upsert({ user_id: session.user.id, layout }, { onConflict: "user_id" });
  if (error) setError(error.message.includes("layout") ? "Couldn't save your layout. Did you run supabase/updates/012-layout.sql?" : error.message);
}

// Drag a section by its handle, or use the arrows.
export function LayoutList({ page, settings, setSettings, session, setError }) {
  const order = layoutOrder(settings, page);
  const labels = Object.fromEntries(LAYOUT[page]);
  const listRef = useRef(null);
  const [drag, setDrag] = useState(null); // { key, order }
  const shown = drag ? drag.order : order;

  const save = (o) => saveLayout({ page, order: o, settings, setSettings, session, setError });
  const move = (i, d) => {
    const j = i + d; if (j < 0 || j >= order.length) return;
    const o = [...order]; [o[i], o[j]] = [o[j], o[i]]; save(o);
  };

  function onDown(e, key) {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ key, order: [...order] });
  }
  function onMove(e) {
    if (!drag) return;
    // New spot = how many of the other sections sit above your finger.
    const others = [...listRef.current.querySelectorAll("[data-lk]")].filter((r) => r.getAttribute("data-lk") !== drag.key);
    const to = others.filter((r) => { const b = r.getBoundingClientRect(); return e.clientY > b.top + b.height / 2; }).length;
    const o = drag.order.filter((k) => k !== drag.key);
    o.splice(to, 0, drag.key);
    if (o.join() !== drag.order.join()) setDrag({ ...drag, order: o });
  }
  function onUp() {
    if (!drag) return;
    if (drag.order.join() !== order.join()) save(drag.order);
    setDrag(null);
  }

  return (
    <div className="layoutlist" ref={listRef} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {shown.map((k, i) => (
        <div key={k} data-lk={k} className={`lrow ${drag?.key === k ? "dragging" : ""}`}>
          <button type="button" className="lhandle" aria-label={`Drag ${labels[k]}`} onPointerDown={(e) => onDown(e, k)}>≡</button>
          <span className="lname">{labels[k]}</span>
          <button type="button" className="mini" aria-label={`Move ${labels[k]} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button type="button" className="mini" aria-label={`Move ${labels[k]} down`} disabled={i === shown.length - 1} onClick={() => move(i, 1)}>↓</button>
        </div>
      ))}
      {!isDefault(order, page) && <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => save(LAYOUT[page].map(([x]) => x))}>Back to the original order</button>}
    </div>
  );
}

// Settings → Layout: pick a page, then arrange it.
export function LayoutSettings(props) {
  const [page, setPage] = useState("budget");
  return (
    <section className="card" id="sec-layout">
      <h2>Page layout</h2>
      <div className="chips">{Object.entries(PAGE_LABEL).map(([k, l]) => (
        <button key={k} type="button" className="chip" aria-pressed={page === k} onClick={() => setPage(k)}>{l}</button>))}</div>
      <LayoutList page={page} {...props} />
      <span className="sm muted">Drag a section by ≡ or use the arrows. Notices (like purchases to review) stay near the top. Your order is saved to your account, so it&apos;s the same on any device.</span>
    </section>
  );
}

// The "Edit layout" button at the bottom of a page and its sheet.
export function EditLayoutButton({ page, ...props }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="linkbtn editlayout" onClick={() => setOpen(true)}>Edit layout</button>
      {open && (
        <>
          <div className="scrim" onClick={() => setOpen(false)} />
          <section className="sheet" role="dialog" aria-modal="true" aria-label={`${PAGE_LABEL[page]} layout`}>
            <div className="top"><h2>{PAGE_LABEL[page]} layout</h2><button type="button" className="mini go" onClick={() => setOpen(false)}>Done</button></div>
            <LayoutList page={page} {...props} />
            <span className="sm muted">You can also change this in Settings → Layout.</span>
          </section>
        </>
      )}
    </>
  );
}
