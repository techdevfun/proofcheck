/**
 * Unit tests: rule evaluation against the shipped fixtures and synthetic
 * temp artifacts (no external network).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeVerdict, exitForVerdict, runAudit } from "../dist/audit.js";
import { loadClaimFile, loadConfig, scaffoldClaim } from "../dist/config.js";
import { diffReports, ruleExplainText } from "../dist/diff.js";
import { findRule } from "../dist/rules.js";
import {
  collectLeanFiles,
  extractTheorems,
  normalizeStatement,
  stripComments,
} from "../dist/scan.js";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FIX = (name) => join(ROOT, "examples", name);

function tmpArtifact(files) {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-unit-"));
  for (const [name, content] of Object.entries(files)) {
    const p = join(dir, name);
    mkdirSync(join(dir, name.split("/").slice(0, -1).join("/")), {
      recursive: true,
    });
    writeFileSync(p, content);
  }
  return dir;
}

const CLEAN_MAIN = "theorem two_plus_two : 2 + 2 = 4 := rfl\n";
const CLEAN_CLAIM = JSON.stringify({
  theorem: "two_plus_two",
  statement: "theorem two_plus_two : 2 + 2 = 4",
  leanVersion: "leanprover/lean4:v4.33.1",
});
const TOOLCHAIN = "leanprover/lean4:v4.33.1\n";

function ruleOf(report, id) {
  return report.rules.find((r) => r.id === id);
}

// ---- scanning helpers ------------------------------------------------------

test("stripComments removes -- comments but keeps line numbers", () => {
  const out = stripComments(
    "theorem a : 1 = 1 := rfl -- sorry here\ntheorem b : 2 = 2 := rfl\n",
  );
  assert.equal(out.split("\n").length, 3);
  assert.ok(!out.includes("sorry"));
  assert.ok(out.includes("theorem b"));
});

test("stripComments removes /- -/ blocks across lines", () => {
  const out = stripComments(
    "/- sorry\nnative_decide -/\ntheorem a : 1 = 1 := rfl\n",
  );
  assert.ok(!out.includes("sorry"));
  assert.ok(!out.includes("native_decide"));
  assert.equal(out.split("\n").length, 4);
});

test("extractTheorems finds the statement up to :=", () => {
  const dir = tmpArtifact({ "Main.lean": CLEAN_MAIN });
  try {
    const files = collectLeanFiles(dir);
    const thms = extractTheorems(files);
    assert.equal(thms.length, 1);
    assert.equal(thms[0].name, "two_plus_two");
    assert.equal(thms[0].statement, "theorem two_plus_two : 2 + 2 = 4");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("normalizeStatement collapses whitespace", () => {
  assert.equal(
    normalizeStatement("theorem  a :\n  1 = 1"),
    "theorem a : 1 = 1",
  );
});

test("findRule returns severity and metadata", () => {
  const p3 = findRule("P3");
  assert.ok(p3);
  assert.equal(p3.severity, "HIGH");
  assert.equal(p3.name, "AXIOM-INVENTORY");
  assert.equal(findRule("nope"), undefined);
});

// ---- verdict precedence ----------------------------------------------------

test("computeVerdict: HIGH fail -> NOT-CHECKED", () => {
  assert.equal(
    computeVerdict([
      { id: "P1", severity: "HIGH", status: "FAIL" },
      { id: "P2", severity: "MEDIUM", status: "PASS" },
    ]),
    "NOT-CHECKED",
  );
});

test("computeVerdict: MEDIUM fail only -> NEEDS-REVIEW", () => {
  assert.equal(
    computeVerdict([
      { id: "P1", severity: "HIGH", status: "PASS" },
      { id: "P2", severity: "MEDIUM", status: "FAIL" },
    ]),
    "NEEDS-REVIEW",
  );
});

test("computeVerdict: SKIP caps at NEEDS-REVIEW", () => {
  assert.equal(
    computeVerdict([{ id: "P4", severity: "HIGH", status: "SKIP" }]),
    "NEEDS-REVIEW",
  );
});

test("computeVerdict: all pass -> VERIFIED (WARN does not block)", () => {
  assert.equal(
    computeVerdict([
      { id: "P1", severity: "HIGH", status: "PASS" },
      { id: "P6", severity: "MEDIUM", status: "WARN" },
    ]),
    "VERIFIED",
  );
});

test("exitForVerdict maps VERIFIED to 0, others to 1", () => {
  assert.equal(exitForVerdict("VERIFIED"), 0);
  assert.equal(exitForVerdict("NEEDS-REVIEW"), 1);
  assert.equal(exitForVerdict("NOT-CHECKED"), 1);
});

// ---- fixture verdicts (locked) ----------------------------------------------

test("clean-proof fixture is VERIFIED, P6 WARN only", () => {
  const r = runAudit(FIX("clean-proof"));
  assert.equal(r.verdict, "VERIFIED");
  assert.equal(r.rules.length, 7);
  assert.equal(ruleOf(r, "P6").status, "WARN");
  assert.ok(r.rules.every((x) => x.status === "PASS" || x.status === "WARN"));
});

test("sorry-proof fixture is NOT-CHECKED with exactly P1, P3 failing", () => {
  const r = runAudit(FIX("sorry-proof"));
  assert.equal(r.verdict, "NOT-CHECKED");
  const failed = r.rules.filter((x) => x.status === "FAIL").map((x) => x.id);
  assert.deepEqual(failed, ["P1", "P3"]);
});

test("statement-mismatch fixture is NOT-CHECKED with only P4 failing", () => {
  const r = runAudit(FIX("statement-mismatch"));
  assert.equal(r.verdict, "NOT-CHECKED");
  const failed = r.rules.filter((x) => x.status === "FAIL").map((x) => x.id);
  assert.deepEqual(failed, ["P4"]);
});

test("native-decide-proof fixture is NEEDS-REVIEW with only P2 failing", () => {
  const r = runAudit(FIX("native-decide-proof"));
  assert.equal(r.verdict, "NEEDS-REVIEW");
  const failed = r.rules.filter((x) => x.status === "FAIL").map((x) => x.id);
  assert.deepEqual(failed, ["P2"]);
});

test("custom-axiom-proof fixture is NOT-CHECKED with exactly P3, P7 failing", () => {
  const r = runAudit(FIX("custom-axiom-proof"));
  assert.equal(r.verdict, "NOT-CHECKED");
  const failed = r.rules.filter((x) => x.status === "FAIL").map((x) => x.id);
  assert.deepEqual(failed, ["P3", "P7"]);
});

// ---- synthetic artifacts ----------------------------------------------------

test("sorry inside a comment does not fail P1", () => {
  const dir = tmpArtifact({
    "Main.lean": "-- this proof has no sorry at all\n" + CLEAN_MAIN,
    "claim.json": CLEAN_CLAIM,
    "lean-toolchain": TOOLCHAIN,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P1").status, "PASS");
    assert.equal(r.verdict, "VERIFIED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("admit fails P1 and P3", () => {
  const dir = tmpArtifact({
    "Main.lean": "theorem two_plus_two : 2 + 2 = 4 := by admit\n",
    "claim.json": CLEAN_CLAIM,
    "lean-toolchain": TOOLCHAIN,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P1").status, "FAIL");
    assert.equal(ruleOf(r, "P3").status, "FAIL");
    assert.equal(r.verdict, "NOT-CHECKED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing claim.json skips P4 and caps the verdict at NEEDS-REVIEW", () => {
  const dir = tmpArtifact({
    "Main.lean": CLEAN_MAIN,
    "lean-toolchain": TOOLCHAIN,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P4").status, "SKIP");
    assert.equal(r.verdict, "NEEDS-REVIEW");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("missing lean-toolchain fails P5 only", () => {
  const dir = tmpArtifact({
    "Main.lean": CLEAN_MAIN,
    "claim.json": CLEAN_CLAIM,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P5").status, "FAIL");
    assert.equal(r.verdict, "NEEDS-REVIEW");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("toolchain version mismatch with the claim fails P5", () => {
  const dir = tmpArtifact({
    "Main.lean": CLEAN_MAIN,
    "claim.json": CLEAN_CLAIM,
    "lean-toolchain": "leanprover/lean4:v4.34.0\n",
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P5").status, "FAIL");
    assert.match(ruleOf(r, "P5").detail, /v4.34.0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("disclosed native_decide passes P2", () => {
  const claim = JSON.stringify({
    theorem: "two_plus_two",
    statement: "theorem two_plus_two : 2 + 2 = 4",
    leanVersion: "leanprover/lean4:v4.33.1",
    disclosedNativeDecide: true,
  });
  const dir = tmpArtifact({
    "Main.lean": "theorem two_plus_two : 2 + 2 = 4 := by native_decide\n",
    "claim.json": claim,
    "lean-toolchain": TOOLCHAIN,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P2").status, "PASS");
    assert.equal(r.verdict, "VERIFIED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("declared-but-unused custom axiom fails P7 only (NEEDS-REVIEW)", () => {
  const dir = tmpArtifact({
    "Main.lean": "axiom spare_axiom : 1 = 1\n" + CLEAN_MAIN,
    "claim.json": CLEAN_CLAIM,
    "lean-toolchain": TOOLCHAIN,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P7").status, "FAIL");
    assert.equal(ruleOf(r, "P3").status, "PASS");
    assert.equal(r.verdict, "NEEDS-REVIEW");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("allowlisted custom axiom passes P7", () => {
  const claim = JSON.stringify({
    theorem: "two_plus_two",
    statement: "theorem two_plus_two : 2 + 2 = 4",
    leanVersion: "leanprover/lean4:v4.33.1",
    allowedAxioms: ["spare_axiom"],
  });
  const dir = tmpArtifact({
    "Main.lean": "axiom spare_axiom : 1 = 1\n" + CLEAN_MAIN,
    "claim.json": claim,
    "lean-toolchain": TOOLCHAIN,
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P7").status, "PASS");
    assert.equal(r.verdict, "VERIFIED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a package named native_decide_proof in lakefile.lean does not trip P2", () => {
  const dir = tmpArtifact({
    "Main.lean": CLEAN_MAIN,
    "claim.json": CLEAN_CLAIM,
    "lean-toolchain": TOOLCHAIN,
    "lakefile.lean": "package native_decide_proof where\n",
  });
  try {
    const r = runAudit(dir);
    assert.equal(ruleOf(r, "P2").status, "PASS");
    assert.equal(r.leanFiles, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("claim.json missing the statement field throws", () => {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-unit-"));
  try {
    const p = join(dir, "claim.json");
    writeFileSync(p, JSON.stringify({ theorem: "x" }));
    assert.throws(() => loadClaimFile(p), /missing required field "statement"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("scaffoldClaim carries the required fields", () => {
  const c = scaffoldClaim();
  assert.ok(c.theorem.length > 0);
  assert.ok(c.statement.includes(c.theorem));
  assert.ok(c.leanVersion);
});

test("loadConfig rejects invalid JSON", () => {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-unit-"));
  try {
    const p = join(dir, "cfg.json");
    writeFileSync(p, "{not json");
    assert.throws(() => loadConfig(p), /not valid JSON/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- diff + explain ----------------------------------------------------------

test("diffReports flags PASS->FAIL and sorry growth, ignores P6", () => {
  const clean = runAudit(FIX("clean-proof"));
  const sorry = runAudit(FIX("sorry-proof"));
  const regs = diffReports(clean, sorry);
  assert.ok(
    regs.some((r) => r.rule === "P1" && r.from === "PASS" && r.to === "FAIL"),
  );
  assert.ok(regs.some((r) => r.rule === "P3"));
  assert.ok(regs.some((r) => r.detail.includes("new sorry")));
  assert.ok(!regs.some((r) => r.rule === "P6"));
  assert.deepEqual(diffReports(clean, clean), []);
});

test("diffReports prints one P1 line when a new sorry is both a regression and count growth", () => {
  const clean = runAudit(FIX("clean-proof"));
  const sorry = runAudit(FIX("sorry-proof"));
  const regs = diffReports(clean, sorry);
  const p1 = regs.filter((r) => r.rule === "P1");
  assert.equal(p1.length, 1);
  assert.equal(p1[0].from, "PASS");
  assert.equal(p1[0].to, "FAIL");
  assert.match(p1[0].detail, /new sorry.*\(0 -> 1\)/);
  assert.deepEqual(
    regs.map((r) => r.rule),
    ["P1", "P3"],
  );
});

test("diffReports keeps one P1 count line when P1 already failed at baseline", () => {
  const sorry = runAudit(FIX("sorry-proof"));
  const base = JSON.parse(JSON.stringify(sorry));
  const p1 = base.rules.find((r) => r.id === "P1");
  p1.detail = p1.detail.replace(
    "1 sorry/admit/sorryAx hit(s)",
    "0 sorry/admit/sorryAx hit(s)",
  );
  const regs = diffReports(base, sorry);
  const p1Regs = regs.filter((r) => r.rule === "P1");
  assert.equal(p1Regs.length, 1);
  assert.equal(p1Regs[0].from, "0 sorry hit(s)");
  assert.equal(p1Regs[0].to, "1 sorry hit(s)");
});

test("ruleExplainText for P4 cites the human contract", () => {
  const text = ruleExplainText("P4");
  assert.ok(text);
  assert.match(text, /de Moura/);
  assert.equal(ruleExplainText("P9"), null);
});
