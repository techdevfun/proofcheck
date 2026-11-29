import type { AuditReport, RuleResult } from "./types.js";

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + " ".repeat(n - s.length);
}

export function printAudit(report: AuditReport, json: boolean): void {
  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(`proofcheck audit ${report.artifact}`);
  console.log(`Lean files scanned: ${report.leanFiles}`);
  if (report.claim) {
    console.log(`Claim: ${report.claim.theorem} (claim.json)`);
  } else {
    console.log("Claim: none (no claim.json - P4 skipped)");
  }
  console.log("");
  for (const r of report.rules) {
    console.log(
      `${r.id} ${pad(r.name, 28)} ${pad(r.status, 4)} [${r.severity}] ${r.detail}`,
    );
    for (const e of r.evidence) {
      console.log(`       - ${e}`);
    }
  }
  if (report.recheck) {
    console.log("");
    console.log(`Recheck: ${report.recheck.note}`);
  }
  console.log("");
  console.log(`Verdict: ${report.verdict}`);
  console.log(report.note);
}

export function printCheck(report: AuditReport): void {
  const failed = report.rules
    .filter((r: RuleResult) => r.status === "FAIL")
    .map((r) => r.id)
    .join(", ");
  const suffix = failed ? ` (${failed})` : "";
  console.log(`${report.verdict} ${report.artifact}${suffix}`);
}

export interface Regression {
  rule: string;
  from: string;
  to: string;
  detail: string;
}

export function printDiff(
  regressions: Regression[],
  baselineVerdict: string,
  currentVerdict: string,
): void {
  console.log(`Baseline verdict: ${baselineVerdict}`);
  console.log(`Current verdict:  ${currentVerdict}`);
  if (regressions.length === 0) {
    console.log(
      "No regression: no rule went from PASS to FAIL, no new sorry, no statement or axiom drift.",
    );
    return;
  }
  console.log(`Regressions (${regressions.length}):`);
  for (const r of regressions) {
    console.log(`  ${r.rule}: ${r.from} -> ${r.to} - ${r.detail}`);
  }
}
