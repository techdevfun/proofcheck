import { existsSync } from "node:fs";
import { join } from "node:path";
import snapshot from "./bernstein.json" with { type: "json" };
import { loadClaimFile, loadConfig } from "./config.js";
import {
  AXIOM_DECL_RE,
  NATIVE_RE,
  SORRY_RE,
  collectLeanFiles,
  extractAxiomDecls,
  extractTheorems,
  findHits,
  normalizeStatement,
  parseToolchain,
  readTextFile,
} from "./scan.js";
import type {
  AuditReport,
  Claim,
  ProofcheckConfig,
  RecheckResult,
  RuleResult,
  Verdict,
} from "./types.js";
import { STANDARD_AXIOMS, VERDICT_NOTE } from "./types.js";

export const VERSION = "0.1.0";

export interface AuditOptions {
  configPath?: string | null;
  recheck?: boolean;
}

function rule(
  id: RuleResult["id"],
  name: string,
  severity: RuleResult["severity"],
  status: RuleResult["status"],
  detail: string,
  evidence: string[] = [],
): RuleResult {
  return { id, name, severity, status, detail, evidence };
}

function fmtHit(h: { file: string; line: number; text: string }): string {
  return `${h.file}:${h.line}: ${h.text}`;
}

export function exitForVerdict(v: Verdict): number {
  return v === "VERIFIED" ? 0 : 1;
}

export function computeVerdict(rules: RuleResult[]): Verdict {
  if (rules.some((r) => r.severity === "HIGH" && r.status === "FAIL")) {
    return "NOT-CHECKED";
  }
  if (
    rules.some((r) => r.severity === "MEDIUM" && r.status === "FAIL") ||
    rules.some((r) => r.status === "SKIP")
  ) {
    return "NEEDS-REVIEW";
  }
  return "VERIFIED";
}

export function runAudit(
  dir: string,
  opts: AuditOptions = {},
  recheck: RecheckResult | null = null,
): AuditReport {
  if (!existsSync(dir)) {
    throw new Error(`proof directory not found: ${dir}`);
  }
  const config: ProofcheckConfig = loadConfig(opts.configPath ?? null);
  const claimPath = join(dir, "claim.json");
  let claim: Claim | null = null;
  if (existsSync(claimPath)) {
    claim = loadClaimFile(claimPath);
  }
  const allowedAxioms = new Set([
    ...(config.allowedAxioms ?? []),
    ...(claim?.allowedAxioms ?? []),
  ]);
  const disclosedNative = Boolean(
    config.disclosedNativeDecide || claim?.disclosedNativeDecide,
  );

  const files = collectLeanFiles(dir, config.ignorePaths ?? []);
  const rules: RuleResult[] = [];

  // P1 NO-SORRY (HIGH)
  const sorryHits = findHits(files, SORRY_RE);
  rules.push(
    sorryHits.length > 0
      ? rule(
          "P1",
          "NO-SORRY",
          "HIGH",
          "FAIL",
          `${sorryHits.length} sorry/admit/sorryAx hit(s) - the proof has a hole even if it builds green.`,
          sorryHits.map(fmtHit),
        )
      : rule(
          "P1",
          "NO-SORRY",
          "HIGH",
          "PASS",
          `no sorry/admit/sorryAx in ${files.length} Lean file(s)`,
        ),
  );

  // P2 NO-NATIVE-DECIDE (MEDIUM)
  const nativeHits = findHits(files, NATIVE_RE);
  if (nativeHits.length > 0 && !disclosedNative) {
    rules.push(
      rule(
        "P2",
        "NO-NATIVE-DECIDE",
        "MEDIUM",
        "FAIL",
        `${nativeHits.length} native-evaluation hit(s) not disclosed in claim.json or config.`,
        nativeHits.map(fmtHit),
      ),
    );
  } else if (nativeHits.length > 0) {
    rules.push(
      rule(
        "P2",
        "NO-NATIVE-DECIDE",
        "MEDIUM",
        "PASS",
        `${nativeHits.length} native-evaluation hit(s), disclosed in claim/config.`,
        nativeHits.map(fmtHit),
      ),
    );
  } else {
    rules.push(
      rule(
        "P2",
        "NO-NATIVE-DECIDE",
        "MEDIUM",
        "PASS",
        "no native_decide / trustCompiler / implemented_by",
      ),
    );
  }

  // P7 first (P3 needs its result): custom axiom declarations.
  const decls = extractAxiomDecls(files);
  const undisclosedDecls = decls.filter((d) => !allowedAxioms.has(d.name));
  const p7 =
    undisclosedDecls.length > 0
      ? rule(
          "P7",
          "NO-CUSTOM-AXIOM-DECL",
          "MEDIUM",
          "FAIL",
          `${undisclosedDecls.length} custom axiom declaration(s) not in the claim/config allowlist.`,
          undisclosedDecls.map((d) => `${d.file}:${d.line}: axiom ${d.name}`),
        )
      : rule(
          "P7",
          "NO-CUSTOM-AXIOM-DECL",
          "MEDIUM",
          "PASS",
          decls.length > 0
            ? `${decls.length} custom axiom declaration(s), all allowlisted.`
            : "no custom axiom declarations",
        );

  // P3 AXIOM-INVENTORY (HIGH): non-standard axiom evidence.
  // sorryAx comes from the P1 scan; a custom axiom counts only when it is
  // USED somewhere (a declared-but-unused axiom proves nothing).
  // Native evaluation is P2's domain (MEDIUM): the blueprint's
  // native-decide fixture must land NEEDS-REVIEW on P2 alone, so a
  // native_decide hit does not fail P3 by itself.
  // Any sorry/admit in source means the compiled artifact's axiom set
  // contains sorryAx (Lean manual: #print axioms reveals it).
  const sorryAxHits = sorryHits;
  const usedCustom: string[] = [];
  for (const d of undisclosedDecls) {
    const used = files.some((f) =>
      f.codeLines.some((line) => {
        if (AXIOM_DECL_RE.test(line)) return false;
        return new RegExp(
          `\\b${d.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
        ).test(line);
      }),
    );
    if (used) usedCustom.push(d.name);
  }
  const nonStandard: string[] = [];
  if (sorryAxHits.length > 0) nonStandard.push("sorryAx (via sorry/admit)");
  for (const n of usedCustom) nonStandard.push(n);
  rules.push(
    nonStandard.length > 0
      ? rule(
          "P3",
          "AXIOM-INVENTORY",
          "HIGH",
          "FAIL",
          `non-standard axiom evidence: ${[...new Set(nonStandard)].join(", ")}.`,
          [
            ...sorryAxHits.map(fmtHit),
            ...undisclosedDecls
              .filter((d) => usedCustom.includes(d.name))
              .map((d) => `${d.file}:${d.line}: axiom ${d.name} (used)`),
          ],
        )
      : rule(
          "P3",
          "AXIOM-INVENTORY",
          "HIGH",
          "PASS",
          "static inventory: no non-standard axiom evidence; standard axioms assumed: " +
            `${STANDARD_AXIOMS.join(", ")} (full inventory needs --recheck with a Lean toolchain).`,
        ),
  );

  // P4 STATEMENT-MATCHES-CLAIM (HIGH)
  if (!claim) {
    rules.push(
      rule(
        "P4",
        "STATEMENT-MATCHES-CLAIM",
        "HIGH",
        "SKIP",
        "no claim.json in the artifact - cannot check the statement against a claim.",
      ),
    );
  } else {
    const theorems = extractTheorems(files);
    const main = theorems.find((t) => t.name === claim.theorem);
    if (!main) {
      rules.push(
        rule(
          "P4",
          "STATEMENT-MATCHES-CLAIM",
          "HIGH",
          "FAIL",
          `theorem "${claim.theorem}" not found in any Lean file.`,
          theorems.map((t) => `${t.file}:${t.line}: theorem ${t.name}`),
        ),
      );
    } else if (
      normalizeStatement(main.statement) === normalizeStatement(claim.statement)
    ) {
      rules.push(
        rule(
          "P4",
          "STATEMENT-MATCHES-CLAIM",
          "HIGH",
          "PASS",
          `statement of "${claim.theorem}" matches claim.json (whitespace-normalized).`,
          [`${main.file}:${main.line}: ${main.statement}`],
        ),
      );
    } else {
      rules.push(
        rule(
          "P4",
          "STATEMENT-MATCHES-CLAIM",
          "HIGH",
          "FAIL",
          `statement of "${claim.theorem}" differs from claim.json - the proof may prove a weaker statement under the same name. A human must read both sides.`,
          [
            `file:    ${main.file}:${main.line}: ${main.statement}`,
            `claim:   ${claim.statement}`,
          ],
        ),
      );
    }
  }

  // P5 TOOLCHAIN-PINNED (MEDIUM)
  const toolchain = parseToolchain(readTextFile(dir, "lean-toolchain"));
  const lakeText =
    readTextFile(dir, "lakefile.lean") ?? readTextFile(dir, "lakefile.toml");
  if (!toolchain) {
    rules.push(
      rule(
        "P5",
        "TOOLCHAIN-PINNED",
        "MEDIUM",
        "FAIL",
        "no lean-toolchain file - the build is not reproducible across Lean versions.",
      ),
    );
  } else if (claim?.leanVersion && toolchain !== claim.leanVersion) {
    rules.push(
      rule(
        "P5",
        "TOOLCHAIN-PINNED",
        "MEDIUM",
        "FAIL",
        `lean-toolchain pins ${toolchain} but claim.json pins ${claim.leanVersion}.`,
        [`lean-toolchain: ${toolchain}`, `claim.json: ${claim.leanVersion}`],
      ),
    );
  } else if (
    claim?.mathlibVersion &&
    (!lakeText || !lakeText.includes(claim.mathlibVersion))
  ) {
    rules.push(
      rule(
        "P5",
        "TOOLCHAIN-PINNED",
        "MEDIUM",
        "FAIL",
        `claim.json pins Mathlib ${claim.mathlibVersion} but no lakefile records that revision.`,
      ),
    );
  } else {
    rules.push(
      rule(
        "P5",
        "TOOLCHAIN-PINNED",
        "MEDIUM",
        "PASS",
        claim?.mathlibVersion
          ? `lean-toolchain pins ${toolchain}; Mathlib ${claim.mathlibVersion} recorded in lakefile.`
          : `lean-toolchain pins ${toolchain}.`,
      ),
    );
  }

  // P6 CHECKER-VERSION-KNOWN-BUGS (MEDIUM, warn-only - never fails).
  const leanCount = (snapshot.counts as Record<string, number>)["Lean 3/4"];
  rules.push(
    rule(
      "P6",
      "CHECKER-VERSION-KNOWN-BUGS",
      "MEDIUM",
      "WARN",
      `Lean 3/4 has ${leanCount} reported soundness bugs ` +
        `(Bernstein snapshot version ${snapshot.version}, checked ${snapshot.checked}). ` +
        `A reported bug is not proof this artifact is affected - warn only.`,
      [`source: ${snapshot.source}`],
    ),
  );

  // P7 goes after P3 in the table order P1..P7.
  rules.push(p7);
  rules.sort((a, b) => a.id.localeCompare(b.id));

  const verdict = computeVerdict(rules);
  return {
    tool: "proofcheck",
    version: VERSION,
    artifact: dir,
    verdict,
    rules,
    leanFiles: files.length,
    claim,
    recheck,
    note: VERDICT_NOTE,
  };
}
