// Reads a receipt photo with Claude (Haiku) and returns its items, prices,
// which ones were taxed, and a suggested category for each.
// Optional: only works if ANTHROPIC_API_KEY is set in Vercel. About 0.1¢ per scan.
import { requireUser, errorResponse } from "@/lib/auth";
import { admin } from "@/lib/supabaseAdmin";

export const maxDuration = 60;
const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
const PRICE_IN = 0.10 / 1e6, PRICE_OUT = 0.50 / 1e6; // dollars per token (Haiku 5.5, prompts under 100K tokens)

export async function POST(req) {
  try {
    const user = await requireUser(req);
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return Response.json({ error: "Receipt scanning isn't set up yet (no ANTHROPIC_API_KEY in Vercel).", code: "nokey" }, { status: 400 });
    const db = admin();
    const { data: settings } = await db.from("user_settings").select("scan_enabled,scan_count,scan_spent").eq("user_id", user.id).maybeSingle();
    if (settings && settings.scan_enabled === false) return Response.json({ error: "Receipt scanning is turned off in Settings.", code: "off" }, { status: 400 });

    const { image, total } = await req.json();
    if (!image || image.length > 6_000_000) return Response.json({ error: "Photo missing or too large." }, { status: 400 });
    const { data: cats } = await db.from("categories").select("id,name,grp,type").eq("user_id", user.id);
    const list = (cats || []).filter((c) => c.grp !== "income").map((c) => `${c.id} | ${c.name} | ${c.type}`).join("\n");

    const prompt = `Read this store receipt and reply with ONLY a JSON object, no other text:
{"store": string, "items": [{"name": string, "qty": number, "unit_price": number, "price": number, "taxed": boolean, "category_id": string}], "subtotal": number, "tax": number, "tax_rate": number | null, "total": number}

Rules:
- One entry per item line. "qty" is how many were bought (1 if not shown; weight items like produce: 1). "unit_price" is the price of one (same as price when qty is 1). "price" is what was paid for that line in total (after any discount/coupon on that item; a separate coupon line can be a negative price).
- "taxed": true if the receipt marks the item as taxable (often a T, TX, or tax-code letter next to the price). If there are no markings, guess: in Washington State, groceries/food are usually not taxed; household goods, pet supplies, alcohol, prepared food and most other things are.
- "tax" is the total sales tax printed on the receipt (0 if none).
- "tax_rate" is the sales tax percentage if it's printed (for example 8.9 for "TAX 8.9%"), otherwise null.
- "category_id": pick the best fit from this list (id | name | kind). Pet food/supplies go to a Pet category if there is one. Food from a grocery store goes to Groceries.
${list}
${total ? `The card was charged ${Number(total).toFixed(2)}.` : ""}`;

    const r = await fetch(`${process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 8000,
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: prompt },
        ] }],
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Claude API error (${r.status})`;
      if (/credit balance/i.test(msg)) return Response.json({ error: "Out of Claude API credit. Add credit at console.anthropic.com, or split this one by hand.", code: "credit" }, { status: 402 });
      if (r.status === 401) return Response.json({ error: "The Claude API key in Vercel isn't working. Check ANTHROPIC_API_KEY.", code: "badkey" }, { status: 400 });
      return Response.json({ error: msg }, { status: 502 });
    }
    const text = (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    const a = text.indexOf("{"), b = text.lastIndexOf("}");
    let data;
    try { data = JSON.parse(text.slice(a, b + 1)); } catch (_) { return Response.json({ error: "Couldn't read that receipt. Try a clearer, flatter photo." }, { status: 422 }); }

    const ids = new Set((cats || []).map((c) => c.id));
    const items = (data.items || []).filter((i) => typeof i.price === "number" && i.name).map((i) => ({
      name: String(i.name).slice(0, 60), price: Math.round(i.price * 100) / 100,
      qty: Number.isFinite(i.qty) && i.qty > 1 ? Math.round(i.qty * 1000) / 1000 : 1,
      unit_price: Number.isFinite(i.unit_price) ? Math.round(i.unit_price * 100) / 100 : null, taxed: !!i.taxed, category_id: ids.has(i.category_id) ? i.category_id : null,
    }));

    // Keep a running total of what scanning has cost.
    const cost = (j.usage?.input_tokens || 0) * PRICE_IN + (j.usage?.output_tokens || 0) * PRICE_OUT;
    await db.from("user_settings").upsert({ user_id: user.id, scan_count: (settings?.scan_count || 0) + 1, scan_spent: Number(settings?.scan_spent || 0) + cost }, { onConflict: "user_id" });

    return Response.json({ store: data.store || null, items, subtotal: data.subtotal ?? null, tax: Number(data.tax) || 0, tax_rate: Number.isFinite(data.tax_rate) && data.tax_rate > 0 && data.tax_rate < 20 ? data.tax_rate : null, total: data.total ?? null, cost });
  } catch (err) { return errorResponse(err); }
}
