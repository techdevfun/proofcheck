export type Severity = "HIGH" | "MEDIUM";
export type RuleStatus = "PASS" | "FAIL" | "WARN" | "SKIP";
export type Verdict = "VERIFIED" | "NEEDS-REVIEW" | "NOT-CHECKED";

export type RuleId = "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7";

export interface RuleResult {
  id: RuleId;
  name: string;
  severity: Severity;
  status: RuleStatus;
  detail: string;
  evidence: string[];
}

export interface Claim {
  theorem: string;
  statement: string;
  leanVersion?: string;
  mathlibVersion?: string;
  allowedAxioms?: string[];
  disclosedNativeDecide?: boolean;
  source?: string;
}

export interface ProofcheckConfig {
  allowedAxioms?: string[];
  disclosedNativeDecide?: boolean;
  ignorePaths?: string[];
}

export interface RecheckResult {
  available: boolean;
  leanVersion: string | null;
  lakeBuild: "pass" | "fail" | "skipped" | "no-lakefile";
  note: string;
}

export interface AuditReport {
  tool: "proofcheck";
  version: string;
  artifact: string;
  verdict: Verdict;
  rules: RuleResult[];
  leanFiles: number;
  claim: Claim | null;
  recheck: RecheckResult | null;
  note: string;
}

export const VERDICT_NOTE =
  "VERIFIED means no gaps were found by the 7 static rules - " +
  "it does not prove the theorem is true; a human must read the statement.";

export const STANDARD_AXIOMS = ["propext", "Classical.choice", "Quot.sound"];
