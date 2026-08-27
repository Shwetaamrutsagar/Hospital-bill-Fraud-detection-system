export const money = (x) => "₹" + Math.round(+x || 0).toLocaleString("en-IN");
export const moneyK = (x) => {
  x = +x || 0;
  return x >= 1e7 ? "₹" + (x / 1e7).toFixed(1) + "Cr"
       : x >= 1e5 ? "₹" + (x / 1e5).toFixed(1) + "L"
       : money(x);
};

export const ACTION_LABEL = {
  AUTO_APPROVE: "Auto-approved",
  REVIEW_IF_CAPACITY: "Review if time allows",
  HUMAN_REVIEW: "Needs review",
  HOLD_AND_ROUTE_TO_SIU: "Hold — send to fraud team",
};
export const ACTION_COLOR = {
  AUTO_APPROVE: "var(--good)",
  REVIEW_IF_CAPACITY: "var(--warn)",
  HUMAN_REVIEW: "var(--a)",
  HOLD_AND_ROUTE_TO_SIU: "var(--bad)",
};

export const scoreColor = (s) =>
  s >= 0.7 ? "var(--red)" : s >= 0.5 ? "var(--orange)" : s >= 0.3 ? "var(--amber)" : "var(--green)";
export const sevColor = (s) =>
  ({ high: "var(--red)", medium: "var(--amber)", low: "#c9a227" }[s] || "var(--faint)");