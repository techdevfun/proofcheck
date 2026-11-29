/**
 * End-to-end tests: run the built CLI as a subprocess against the shipped
 * fixtures and synthetic temp artifacts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const CLI = join(ROOT, "dist", "cli.js");
const FIX = (name) => join(ROOT, "examples", name);

function run(args, opts = {}) {
  return spawnSync("node", [CLI, ...args], { encoding: "utf8", ...opts });
}

test("audit clean-proof exits 0 and prints VERIFIED", () => {
  const r = run(["audit", FIX("clean-proof")]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Verdict: VERIFIED/);
});

test("audit sorry-proof exits 1 and prints NOT-CHECKED", () => {
  const r = run(["audit", FIX("sorry-proof")]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Verdict: NOT-CHECKED/);
  assert.match(r.stdout, /P1 NO-SORRY\s+FAIL/);
});

test("check prints one terse line with the right exit code", () => {
  const ok = run(["check", FIX("clean-proof")]);
  assert.equal(ok.status, 0);
  assert.match(ok.stdout.trim(), /^VERIFIED /);
  assert.equal(ok.stdout.trim().split("\n").length, 1);
  const bad = run(["check", FIX("sorry-proof")]);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /^NOT-CHECKED .* \(P1, P3\)/);
});

test("audit --json parses and carries verdict + 7 rules", () => {
  const r = run(["audit", "--json", FIX("native-decide-proof")]);
  assert.equal(r.status, 1);
  const report = JSON.parse(r.stdout);
  assert.equal(report.verdict, "NEEDS-REVIEW");
  assert.equal(report.rules.length, 7);
  assert.equal(report.tool, "proofcheck");
});

test("diff catches a regression and passes on identical artifacts", () => {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-e2e-"));
  try {
    const base = join(dir, "baseline.json");
    const clean = execFileSync(
      "node",
      [CLI, "audit", "--json", FIX("clean-proof")],
      {
        encoding: "utf8",
      },
    );
    writeFileSync(base, clean);
    const reg = run(["diff", "--baseline", base, FIX("sorry-proof")]);
    assert.equal(reg.status, 1);
    assert.match(reg.stdout, /Regressions \(/);
    const same = run(["diff", "--baseline", base, FIX("clean-proof")]);
    assert.equal(same.status, 0);
    assert.match(same.stdout, /No regression/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("explain prints a rule with sources; unknown rule exits 2", () => {
  const r = run(["explain", "P1"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /P1 NO-SORRY/);
  assert.match(r.stdout, /Bernstein/);
  const list = run(["explain"]);
  assert.equal(list.status, 0);
  assert.match(list.stdout, /P7 NO-CUSTOM-AXIOM-DECL/);
  const bad = run(["explain", "P9"]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /unknown rule/);
});

test("init scaffolds config + claim; second init refuses", () => {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-e2e-"));
  try {
    const target = join(dir, "shop");
    const first = run(["init", target]);
    assert.equal(first.status, 0);
    assert.ok(existsSync(join(target, "proofcheck.config.json")));
    assert.ok(existsSync(join(target, "claim.json")));
    const claim = JSON.parse(readFileSync(join(target, "claim.json"), "utf8"));
    assert.equal(claim.theorem, "my_theorem");
    const second = run(["init", target]);
    assert.equal(second.status, 2);
    assert.match(second.stderr, /already exists/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("audit on a missing directory exits 2", () => {
  const r = run(["audit", join(tmpdir(), "proofcheck-no-such-dir-xyz")]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not found/);
});

test("audit with an invalid claim.json exits 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-e2e-"));
  try {
    writeFileSync(join(dir, "Main.lean"), "theorem a : 1 = 1 := rfl\n");
    writeFileSync(join(dir, "claim.json"), JSON.stringify({ theorem: "a" }));
    const r = run(["audit", dir]);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /missing required field "statement"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--version and --help work", () => {
  const v = run(["--version"]);
  assert.equal(v.status, 0);
  assert.match(v.stdout, /^proofcheck 0\.1\.0/);
  const h = run(["--help"]);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /proofcheck audit <proof-dir>/);
});

test("unknown command exits 2", () => {
  const r = run(["frobnicate"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown command/);
});

test("audit --recheck skips cleanly with no Lean toolchain", () => {
  // Spawn node by absolute path: the test restricts PATH for the child
  // (so no lean/lake is found), and on CI runners node is not in /usr/bin.
  const r = spawnSync(
    process.execPath,
    [CLI, "audit", "--recheck", FIX("clean-proof")],
    {
      encoding: "utf8",
      env: { ...process.env, PATH: "/usr/bin:/bin" },
    },
  );
  assert.equal(r.status, 0);
  assert.match(r.stdout, /recheck skipped: no Lean toolchain/);
});

test("audit --recheck uses a stub lean/lake toolchain when present", () => {
  const dir = mkdtempSync(join(tmpdir(), "proofcheck-e2e-"));
  try {
    const bin = join(dir, "bin");
    const art = join(dir, "art");
    writeFileSync(join(dir, "x"), "");
    mkdirSync(bin, { recursive: true });
    mkdirSync(art, { recursive: true });
    writeFileSync(
      join(bin, "lean"),
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "Lean (version 4.33.1, commit abc)"; fi\nexit 0\n',
      { mode: 0o755 },
    );
    writeFileSync(join(bin, "lake"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    writeFileSync(
      join(art, "Main.lean"),
      "theorem two_plus_two : 2 + 2 = 4 := rfl\n",
    );
    writeFileSync(
      join(art, "claim.json"),
      JSON.stringify({
        theorem: "two_plus_two",
        statement: "theorem two_plus_two : 2 + 2 = 4",
        leanVersion: "leanprover/lean4:v4.33.1",
      }),
    );
    writeFileSync(join(art, "lean-toolchain"), "leanprover/lean4:v4.33.1\n");
    writeFileSync(join(art, "lakefile.lean"), "package stub_proof where\n");
    const r = spawnSync(
      process.execPath,
      [CLI, "audit", "--recheck", "--json", art],
      {
        encoding: "utf8",
        env: { ...process.env, PATH: `${bin}:/usr/bin:/bin` },
      },
    );
    assert.equal(r.status, 0);
    const report = JSON.parse(r.stdout);
    assert.equal(report.recheck.available, true);
    assert.equal(report.recheck.lakeBuild, "pass");
    assert.match(report.recheck.leanVersion, /4\.33\.1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
