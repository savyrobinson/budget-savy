export const money = (n, digits = 2) =>
  (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });

export const shortDate = (d) =>
  new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

export const dayLabel = (d) =>
  new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
