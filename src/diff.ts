import type { AuditReport } from "./types.js";
import { RULES } from "./rules.js";

/** Compare a baseline audit report with a fresh one; return regressions. */
export function diffReports(
  baseline: AuditReport,
  current: AuditReport,
): { rule: string; from: string; to: string; detail: string }[] {
  const out: { rule: string; from: string; to: string; detail: string }[] = [];
  const baseById = new Map(baseline.rules.map((r) => [r.id, r]));
  for (const cur of current.rules) {
    const base = baseById.get(cur.id);
    if (!base) continue;
    // P6 is warn-only by design: WARN is its steady state, never a regression.
    if (cur.id === "P6") continue;
    if (base.status === "PASS" && cur.status === "FAIL") {
      out.push({
        rule: cur.id,
        from: "PASS",
        to: "FAIL",
        detail: cur.detail,
      });
    } else if (base.status === "PASS" && cur.status === "SKIP") {
      out.push({
        rule: cur.id,
        from: "PASS",
        to: "SKIP",
        detail: cur.detail,
      });
    }
  }
  // Sorry count growth is a regression even if P1 already failed.
  const baseSorry = countSorry(baseline);
  const curSorry = countSorry(current);
  if (curSorry > baseSorry) {
    const existing = out.find((r) => r.rule === "P1");
    if (existing) {
      // A new sorry is both a PASS -> FAIL regression and a sorry-count
      // growth: fold the count into the one P1 line instead of printing
      // the same rule twice.
      existing.detail += ` - new sorry/admit/sorryAx hits since the baseline (${baseSorry} -> ${curSorry}).`;
    } else {
      out.push({
        rule: "P1",
        from: `${baseSorry} sorry hit(s)`,
        to: `${curSorry} sorry hit(s)`,
        detail: "new sorry/admit/sorryAx hits since the baseline",
      });
    }
  }
  return out;
}

function countSorry(report: AuditReport): number {
  const p1 = report.rules.find((r) => r.id === "P1");
  if (!p1 || p1.status === "PASS") return 0;
  const m = /(\d+) sorry\/admit\/sorryAx hit/.exec(p1.detail);
  return m ? Number(m[1]) : p1.evidence.length;
}

export function ruleListText(): string {
  return RULES.map(
    (r) => `${r.id} ${r.name} [${r.severity}]\n  ${r.short}`,
  ).join("\n");
}

export function ruleExplainText(id: string): string | null {
  const r = RULES.find(
    (x) => x.id === id.toUpperCase() || x.name === id.toUpperCase(),
  );
  if (!r) return null;
  const lines = [
    `${r.id} ${r.name} [${r.severity}]`,
    "",
    r.short,
    "",
    "Why it matters:",
    r.why,
    "",
    "Sources:",
    ...r.anchors.map((a) => `- ${a}`),
  ];
  return lines.join("\n");
}
