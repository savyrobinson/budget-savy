// Pulls new, changed and removed transactions from Plaid for one linked login
// ("item") and saves them, plus current account balances, to Supabase.
import { admin } from "./supabaseAdmin";
import { plaid } from "./plaid";
import { notifyNewTransactions } from "./push";

async function fetchAllChanges(accessToken, startCursor) {
  let cursor = startCursor || undefined;
  const added = [], modified = [], removed = [];
  let hasMore = true;
  while (hasMore) {
    const { data } = await plaid().transactionsSync({ access_token: accessToken, cursor, count: 500 });
    added.push(...data.added);
    modified.push(...data.modified);
    removed.push(...data.removed);
    hasMore = data.has_more;
    cursor = data.next_cursor;
  }
  return { added, modified, removed, cursor };
}

function toRow(t, userId) {
  return {
    id: t.transaction_id,
    user_id: userId,
    account_id: t.account_id,
    date: t.authorized_date || t.date,
    posted_date: t.date,
    merchant: t.merchant_name || t.name,
    description: t.name,
    amount: t.amount, // Plaid: positive = money out, negative = money in
    pending: t.pending,
    plaid_category: t.personal_finance_category?.primary || null,
    plaid_category_detail: t.personal_finance_category?.detailed || null,
    logo_url: t.logo_url || null,
  };
}

export async function syncItem(item) {
  const db = admin();

  // 1. Accounts and balances first (transactions point to these accounts)
  const { data: acctData } = await plaid().accountsGet({ access_token: item.access_token });
  const accountRows = acctData.accounts.map((a) => ({
    id: a.account_id,
    user_id: item.user_id,
    item_id: item.item_id,
    institution_name: item.institution_name,
    name: a.name,
    official_name: a.official_name,
    mask: a.mask,
    type: a.type,
    subtype: a.subtype,
    current_balance: a.balances.current,
    available_balance: a.balances.available,
    credit_limit: a.balances.limit,
    updated_at: new Date().toISOString(),
  }));
  if (accountRows.length) {
    const { error } = await db.from("accounts").upsert(accountRows, { onConflict: "id" });
    if (error) throw new Error(`Saving accounts failed: ${error.message}`);
  }

  // 2. Transactions
  let changes;
  try {
    changes = await fetchAllChanges(item.access_token, item.cursor);
  } catch (err) {
    // If data changed mid-download Plaid asks us to start over from the saved cursor.
    if (err?.response?.data?.error_code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") {
      changes = await fetchAllChanges(item.access_token, item.cursor);
    } else throw err;
  }

  const addedRows = changes.added.map((t) => toRow(t, item.user_id));

  // When a pending charge posts, Plaid removes the pending one and adds a new one.
  // Carry over anything you already did to the pending one (category, note, review).
  const pendingIds = changes.added.map((t) => t.pending_transaction_id).filter(Boolean);
  if (pendingIds.length) {
    const { data: olds } = await db
      .from("transactions")
      .select("id, category, note, reviewed")
      .in("id", pendingIds);
    const byId = Object.fromEntries((olds || []).map((o) => [o.id, o]));
    changes.added.forEach((t, i) => {
      const old = byId[t.pending_transaction_id];
      if (old) {
        Object.assign(addedRows[i], { category: old.category, note: old.note, reviewed: old.reviewed });
        addedRows[i].__seen = true; // already notified when it was pending
      }
    });
  }

  // Upsert new rows; for changed rows only refresh Plaid's fields (keeps your category/note).
  // Your merchant rules: sort and approve new purchases from stores you've set a rule for.
  const { data: rules } = await db.from("merchant_rules").select("merchant,category_id").eq("user_id", item.user_id);
  if (rules?.length) {
    const byMerchant = Object.fromEntries(rules.map((r) => [r.merchant, r.category_id]));
    for (const r of addedRows) {
      const cat = !r.__seen && !r.category && r.amount > 0 && byMerchant[(r.merchant || "").toLowerCase()];
      if (cat) Object.assign(r, { category: cat, reviewed: true, by_rule: true });
    }
  }
  const toNotify = addedRows.filter((r) => !r.__seen);
  addedRows.forEach((r) => delete r.__seen);
  const upserts = [...addedRows, ...changes.modified.map((t) => toRow(t, item.user_id))];
  for (let i = 0; i < upserts.length; i += 500) {
    const { error } = await db.from("transactions").upsert(upserts.slice(i, i + 500), { onConflict: "id" });
    if (error) throw new Error(`Saving transactions failed: ${error.message}`);
  }
  const removedIds = changes.removed.map((r) => r.transaction_id).filter(Boolean);
  if (removedIds.length) await db.from("transactions").delete().in("id", removedIds);

  // 3. Notify about new purchases (never let a notification problem break the sync)
  try { await notifyNewTransactions(item.user_id, toNotify); } catch (err) { console.error("Notify failed", err?.message); }

  // 4. Remember where we left off
  await db
    .from("plaid_items")
    .update({ cursor: changes.cursor, last_synced_at: new Date().toISOString() })
    .eq("item_id", item.item_id);

  return { added: changes.added.length, modified: changes.modified.length, removed: removedIds.length };
}

export async function syncUser(userId) {
  const { data: items, error } = await admin().from("plaid_items").select("*").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const totals = { added: 0, modified: 0, removed: 0, items: items.length };
  for (const item of items) {
    const r = await syncItem(item);
    totals.added += r.added; totals.modified += r.modified; totals.removed += r.removed;
  }
  return totals;
}
