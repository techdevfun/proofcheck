#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runAudit, VERSION, exitForVerdict } from "./audit.js";
import { writeScaffolds } from "./config.js";
import { diffReports, ruleExplainText, ruleListText } from "./diff.js";
import { runRecheck } from "./recheck.js";
import { printAudit, printCheck, printDiff } from "./report.js";
import { RULES } from "./rules.js";
import type { AuditReport } from "./types.js";

const HELP = `proofcheck ${VERSION} - audit a Lean 4 proof artifact

Usage:
  proofcheck init [dir]              scaffold proofcheck.config.json + claim.json
  proofcheck audit <proof-dir>       full audit (7 rules P1-P7) + verdict
    --json                           print the report as JSON
    --recheck                        also run lake build when a Lean toolchain is present
    --config <path>                  extra config file (allowlist, disclosures)
  proofcheck check <proof-dir>       terse CI gate: 1 line + exit code
    --config <path>
  proofcheck diff --baseline <file> <proof-dir>
                                     compare against an audit --json baseline; exit 1 on regression
  proofcheck explain [rule]          explain one rule (P1-P7) or list all rules
  proofcheck --version               print the version
  proofcheck --help                  print this help

Exit codes: 0 = VERIFIED (audit/check) or no regression (diff),
  1 = NOT-CHECKED / NEEDS-REVIEW or regression found,
  2 = input error (missing directory, bad claim.json, unknown command).

VERIFIED means no gaps were found by the 7 static rules - it does not
prove the theorem is true; a human must read the statement.
Install from source only: npm install, then npm run build.
`;

function fail(message: string): never {
  console.error(`proofcheck: ${message}`);
  process.exit(2);
}

function parseFlags(args: string[]): {
  rest: string[];
  json: boolean;
  recheck: boolean;
  config: string | null;
} {
  const rest: string[] = [];
  let json = false;
  let recheck = false;
  let config: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") json = true;
    else if (a === "--recheck") recheck = true;
    else if (a === "--config") {
      const next = args[i + 1];
      if (!next) fail("--config needs a path");
      config = next;
      i += 1;
    } else if (a.startsWith("--config=")) {
      config = a.slice("--config=".length);
    } else if (a.startsWith("-")) {
      fail(`unknown flag: ${a}`);
    } else {
      rest.push(a);
    }
  }
  return { rest, json, recheck, config };
}

function cmdInit(args: string[]): void {
  const dir = args[0] ?? ".";
  if (!existsSync(dir)) {
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      fail(`cannot create directory: ${dir}`);
    }
  }
  try {
    const out = writeScaffolds(dir);
    console.log(`Created ${join(dir, "proofcheck.config.json")}`);
    console.log(`Created ${join(dir, "claim.json")}`);
    void out;
    console.log(
      "Next: edit claim.json (theorem, statement, Lean version), then run: proofcheck audit " +
        dir,
    );
  } catch (e) {
    fail((e as Error).message);
  }
}

function cmdAudit(args: string[]): void {
  const { rest, json, recheck, config } = parseFlags(args);
  const dir = rest[0];
  if (!dir) fail("audit needs a proof directory: proofcheck audit <proof-dir>");
  let report: AuditReport;
  try {
    const rec = recheck ? runRecheck(dir) : null;
    report = runAudit(dir, { configPath: config, recheck }, rec);
  } catch (e) {
    fail((e as Error).message);
  }
  printAudit(report, json);
  process.exit(exitForVerdict(report.verdict));
}

function cmdCheck(args: string[]): void {
  const { rest, config } = parseFlags(args);
  const dir = rest[0];
  if (!dir) fail("check needs a proof directory: proofcheck check <proof-dir>");
  let report: AuditReport;
  try {
    report = runAudit(dir, { configPath: config });
  } catch (e) {
    fail((e as Error).message);
  }
  printCheck(report);
  process.exit(exitForVerdict(report.verdict));
}

function cmdDiff(args: string[]): void {
  let baselinePath: string | null = null;
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--baseline") {
      const next = args[i + 1];
      if (!next) fail("--baseline needs a file");
      baselinePath = next;
      i += 1;
    } else if (a.startsWith("--baseline=")) {
      baselinePath = a.slice("--baseline=".length);
    } else if (a.startsWith("-")) {
      fail(`unknown flag: ${a}`);
    } else {
      rest.push(a);
    }
  }
  if (!baselinePath) fail("diff needs --baseline <file>");
  const dir = rest[0];
  if (!dir)
    fail(
      "diff needs a proof directory: proofcheck diff --baseline <file> <proof-dir>",
    );
  let baseline: AuditReport;
  try {
    baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as AuditReport;
  } catch (e) {
    fail(`cannot read baseline ${baselinePath}: ${(e as Error).message}`);
  }
  if (!baseline || !Array.isArray(baseline.rules)) {
    fail(
      `baseline ${baselinePath} is not a proofcheck audit report (run audit --json first)`,
    );
  }
  let current: AuditReport;
  try {
    current = runAudit(dir, {});
  } catch (e) {
    fail((e as Error).message);
  }
  const regressions = diffReports(baseline, current);
  printDiff(regressions, baseline.verdict, current.verdict);
  process.exit(regressions.length > 0 ? 1 : 0);
}

function cmdExplain(args: string[]): void {
  const id = args[0];
  if (!id) {
    console.log("proofcheck rules (7 static rules):");
    console.log("");
    console.log(ruleListText());
    console.log("");
    console.log("Run: proofcheck explain P1  (or any P1-P7 rule id)");
    return;
  }
  const text = ruleExplainText(id);
  if (!text) {
    const known = RULES.map((r) => r.id).join(", ");
    fail(`unknown rule: ${id} (known rules: ${known})`);
  }
  console.log(text);
}

function main(): void {
  const args = process.argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(HELP);
    return;
  }
  if (cmd === "--version" || cmd === "-v") {
    console.log(`proofcheck ${VERSION}`);
    return;
  }
  const rest = args.slice(1);
  switch (cmd) {
    case "init":
      cmdInit(rest);
      break;
    case "audit":
      cmdAudit(rest);
      break;
    case "check":
      cmdCheck(rest);
      break;
    case "diff":
      cmdDiff(rest);
      break;
    case "explain":
      cmdExplain(rest);
      break;
    default:
      fail(`unknown command: ${cmd} (run proofcheck --help)`);
  }
}

main();
