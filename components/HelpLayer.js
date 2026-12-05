"use client";
import { useEffect, useRef, useState } from "react";

// Help mode: dims the screen, shows the parts you can learn about in full color,
// and explains whichever one you tap. Page tabs still work while it's on.
const HELP = {
  common: [
    ["nav.tabs", "Pages", "Budget, Activity, Accounts, Goals and Trends. Tap one while help is on to learn about that page too."],
    ["#gearBtn", "Settings", "Tabs across the top: Budget (categories and amounts), Layout (section order), Alerts, Rules and More (Face ID, receipts, sales tax, your account)."],
  ],
  budget: [
    [".monthnav", "Months", "Look back at earlier months. Arrows move one month at a time."],
    [".hero", "This month at a glance", "What's left for everyday spending, how much you've spent, and whether you're on pace. The thin line on the bar is today: staying left of it means you're on track. Below: income received and bills paid."],
    ["#leftoversAlert", "Leftovers", "At the start of each month, decide what to do with money left in each category: roll it over into the same category for this month, send it to a savings goal or loan, or leave it. Savings and loan choices wait for your bank to show the transfer, and you get a notification if it doesn't show up as complete within 3 days."],
    ["#sec-moves", "Planned money moves", "Money you chose to send to savings or a loan. The app can't move money, so you make the transfer, and it's checked off when your bank shows it. If no matching transfer shows up after 3 days, the card turns orange and you get a notification. Then you can keep waiting, roll it over instead, edit the plan, or tap I moved it."],
    ["#sec-owed", "Owed to you", "When you pay for a group and a friend owes you their share, only your part counts against your budget. When their Venmo or Zelle shows up, the app matches it so it isn't counted as income. Got cash? Tap Got it in cash. Covering it yourself? Their share moves into your budget. After 14 days (change it in Settings) you get one reminder, and you can copy a friendly text to send them."],
    ["#sec-work", "Waiting on reimbursement", "Work expenses you paid for. They stay out of your budget. When a reimbursement or bigger paycheck pays you back, open it and pick which expenses it covered. If it takes too long you get a reminder to check with payroll."],
    ["#reviewAlert", "Purchases to review", "New purchases wait here until you approve them or pick a category."],
    ["#reportAlert", "Your monthly report", "A look at last month: what went well, what went over, and ideas to save, with dollar amounts."],
    ["#sec-cal", "Upcoming bills", "Orange dots are bills still due, green are paid. Below the calendar: what's due next and whether it's on autopay or has a reminder."],
    ["#sec-income", "Income", "What's come in this month vs. what you expect. Reimbursements and friends paying you back aren't counted as income."],
    ["#sec-bills", "Bills", "Each bill, whether it's paid, and when it's due. Yearly bills show the amount to set aside this month. Tap a bill to see the charges."],
    ["#sec-funds", "Bill savings funds", "For bills you pay once or twice a year, like car insurance. Set the same kind of amount aside every month so the big bill comes out of this fund and doesn't wreck that month's budget. Put in less one month and later months go up a little; put in more and they go down."],
    [".editlayout", "Edit layout", "Change the order of the sections on this page. Also in Settings → Layout."],
    ["#sec-everyday", "Everyday spending", "Spent vs. budget for each category. The line is today, so you can see if you're on pace. Tap a category to see each purchase."],
  ],
  activity: [
    [".searchbar input", "Search", "Find any purchase by store, note, category, how you paid, or amount."],
    [".addbtn", "Add a purchase", "For spending your linked accounts won't show: cash, Apple Cash, gift cards, a card you didn't link. If you used Apple Pay with a linked card, skip this, since it shows up on its own."],
    ["#sec-review", "To review", "Approve the suggested category, or tap a purchase to open it. Inside you can pick a category, split it, scan or attach a receipt, mark a work expense or someone paying you back, and add a note. Tap ? inside a purchase to learn each part."],
    ["#approveAll", "Approve all", "Accept every suggested category at once."],
    ["#sec-history", "Reviewed", "Everything you've already reviewed, newest first. Transfers show once and never count as spending."],
  ],
  accounts: [
    ["#linkBtn", "Link an account", "Connect a bank, card or loan through Plaid. You sign in inside Plaid's window; the app never sees your bank password."],
    ["#addAcctBtn", "Add by hand", "Add an account you don't want to link, like a loan you're paying off soon. Loans also show in Goals, where the payments you enter lower the balance. Other accounts are a name and balance you update yourself."],
    ["#syncBtn", "Sync now", "Pull the latest purchases and balances. The app also syncs when you open it and once a day on its own."],
    ["#sec-totals", "Totals", "Cash in checking and savings (with your savings total on its own line), and what you owe on cards and loans, including accounts you added by hand and loans you track in Goals."],
    ["#sec-accounts", "Your accounts", "Tap an account to give it a nickname."],
    [".editlayout", "Edit layout", "Change the order of the sections on this page. Also in Settings → Layout."],
    ["#sec-testnotif", "Test a notification", "Test mode only: makes up a purchase so you can see a notification arrive."],
  ],
  goals: [
    ["#sec-savetotal", "Your savings", "The total in your savings account, and how it's divided: each savings goal, each bill fund (like car insurance), and anything not assigned yet."],
    ["#sec-billfunds", "Bill funds", "Money set aside for bills you pay once or twice a year. Each month's amount is figured from what's still needed and the months left."],
    ["#sec-savings", "Savings goals", "Split your savings into goals and track each one. Leftovers and transfers you mark for a goal count toward it automatically; tap I added money for anything the app can't see."],
    [".editlayout", "Edit layout", "Change the order of the sections on this page. Also in Settings → Layout."],
    ["#sec-loan", "Loan payoff", "Add payments as your standard amount, a custom amount (anything over your monthly payment goes all to principal), or a principal-only payment. Tap Edit on any payment to change it between regular and principal only, or enter your lender's exact principal. Below, pick an extra monthly amount to see how much sooner you'd be done."],
  ],
  trends: [
    [".seg3", "Views", "By month, this year, or your spending reports."],
    ["#chartbox", "Earned vs. spent", "Each month's income (blue) and spending (orange). Tap a month to see its categories."],
    ["[data-report]", "Reports", "Pick a month or the whole year. Reports show what went well, what went over, and how much you could save."],
    [".wcard", "Things to work on", "One card per category that went over budget, with ideas and what they'd save. Biggest savings first. Suggestions only show up when a budget wasn't met."],
    ["#sec-check", "Budget check", "Categories you're over or under every month. Adjusting the budget to match real life makes the rest of the app more accurate."],
  ],
  settings: [
    [".settabs", "Settings pages", "Budget: your categories and amounts. Layout: the order of sections on Budget, Accounts and Goals. Alerts: notifications and reminder timing. Rules: stores the app sorts for you. More: Face ID, receipts and sales tax, and your account."],
    ["#sec-layout", "Page layout", "Pick a page, then drag sections by ≡ or use the arrows. You can also tap Edit layout at the bottom of that page."],
    ["#sec-notif", "Notifications", "Turn on notifications for this phone, send a test, and choose which ones you get."],
    ["#sec-lock", "Face ID lock", "Ask for Face ID when you open the app, and how long you can be away before it locks again."],
    ["#sec-budget", "Your budget", "Tap any category to change its name, amount, section and kind. Bills also have due dates, autopay, reminders, parts and yearly settings."],
    ["#sec-receipts", "Receipts & sales tax", "Your standard sales tax rate, and receipt scanning on or off (about 0.1¢ per scan)."],
    ["#sec-rules", "Merchant rules", "Stores the app sorts for you automatically. Change the category or remove a rule."],
    ["#sec-remind", "Reminder timing", "How long to wait before reminding you about money friends or work still owe you."],
  ],
  sheet: [
    [".sheet .chips", "Category", "Pick where this purchase goes. Bills and everyday spending are grouped like the Budget page."],
    ["#oweBox", "Someone's paying me back", "Paid for a group, like dinner? Enter who owes you and how much, or tap Split 2, 3 or 4 ways. Only your share counts against your budget; their share waits in Owed to you until they pay."],
    ["#workBox", "Work expense", "For something your job will pay you back for. It stays out of your budget and waits for the reimbursement."],
    ["#splitBtn", "Split across categories", "For a store run with more than one kind of thing. Use Put everything in to set one category for every item, then change just the ones that belong somewhere else. In your budget it still shows as one purchase in each category, with that category's share. Check Taxed for things that get sales tax and the app adds it at your tax rate (groceries usually aren't taxed in Washington). You can change the rate for one purchase. The main category gets whatever is left."],
    ["#scanBtn", "Scan receipt", "Take a photo and the app reads each item and price, then suggests a category for each one. Sales tax is taken from the receipt and spread across only the taxed items by price, so each category gets its true share. Change anything before saving. Each scan costs about a tenth of a cent from your Claude API credit."],
    [".sheet .receipt", "Receipt photo", "Keep a picture of the receipt with the purchase (always free). Wrong receipt? Remove it; if you'd scanned it, its items are cleared too."],
    ["#note", "Note", "What it was for. Some categories (like Miscellaneous) require one so you remember later."],
  ],
};

export default function HelpLayer({ on, setOn, tab, sheetOpen }) {
  const [tip, setTip] = useState(null);
  const map = useRef({});

  useEffect(() => {
    const clear = () => {
      document.querySelectorAll("[data-helpid]").forEach((el) => { el.removeAttribute("data-helpid"); el.classList.remove("helpable", "helpbg"); });
      document.querySelectorAll(".sheetdim").forEach((d) => d.remove());
    };
    if (!on) { clear(); setTip(null); return; }
    const apply = () => {
      clear();
      const sheet = sheetOpen ? document.querySelector(".sheet") : null;
      const list = sheet ? HELP.sheet : [...HELP.common, ...(HELP[tab] || [])];
      map.current = {};
      list.forEach(([sel, title, text], i) => {
        const el = (sheet || document).querySelector(sel);
        if (!el || el.closest("[hidden]")) return;
        el.setAttribute("data-helpid", i);
        el.classList.add("helpable");
        const bg = getComputedStyle(el).backgroundColor;
        if (bg === "rgba(0, 0, 0, 0)" || bg === "transparent") el.classList.add("helpbg");
        map.current[i] = { title, text };
      });
      if (sheet) {
        const d = document.createElement("div");
        d.className = "sheetdim"; d.style.height = `${sheet.scrollHeight}px`;
        sheet.prepend(d);
      }
    };
    apply();
    const root = document.querySelector("main") || document.body;
    let t; const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { mo.disconnect(); apply(); mo.observe(root, { childList: true, subtree: true }); }, 150); });
    mo.observe(root, { childList: true, subtree: true });
    // Taps: highlighted part → explain it. Page tabs still work. Everything else is paused.
    const onClick = (e) => {
      if (e.target.closest(".helpbar, .helptip")) return;
      const h = e.target.closest("[data-helpid]");
      if (h && !h.matches("nav.tabs")) { e.preventDefault(); e.stopPropagation(); setTip(map.current[h.getAttribute("data-helpid")]); return; }
      if (e.target.closest("nav.tabs")) return;
      e.preventDefault(); e.stopPropagation();
    };
    document.addEventListener("click", onClick, true);
    return () => { document.removeEventListener("click", onClick, true); mo.disconnect(); clearTimeout(t); clear(); };
  }, [on, tab, sheetOpen]);

  if (!on) return null;
  return (
    <>
      {!sheetOpen && <div className="helpdim" />}
      <div className={`helpbar ${sheetOpen ? "top" : ""}`} role="status">
        <div><b>Help is on</b><span className="sm"> Tap a highlighted part to learn about it.</span></div>
        <button type="button" className="mini go" onClick={() => setOn(false)}>Done</button>
      </div>
      {tip && (
        <div className={`helptip ${sheetOpen ? "bottom" : ""}`} role="dialog" aria-labelledby="helpT">
          <b id="helpT">{tip.title}</b><span>{tip.text}</span>
          <button type="button" className="mini go" onClick={() => setTip(null)}>Got it</button>
        </div>
      )}
    </>
  );
}
