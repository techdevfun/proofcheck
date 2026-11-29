# proofcheck

Audit a Lean 4 proof artifact before you trust it: sorry scan, axiom
inventory, statement-vs-claim diff, toolchain pin - one verdict and an
exit code for CI.

"Computer-checked" is not the same as "worth trusting". A file can build
green while it contains `sorry`, rests on an unknown axiom, or proves a
weaker statement than the one announced. proofcheck turns the 3-fact audit
(clean build, statement matches the claim, clean axioms) into one command
you can run in CI.

![proofcheck demo](demo/proofcheck-demo.gif)

## Install

Install from source only. The `proofcheck` name on npm is not published,
and this repo does not publish it.

```sh
git clone https://github.com/techdevfun/proofcheck.git
cd proofcheck
npm install
npm run build
```

Then run `./dist/cli.js`, or link it locally with `npm link` for your own
machine. Requires Node 20+.

## Quick start

```sh
proofcheck init my-proof        # scaffold proofcheck.config.json + claim.json
# edit claim.json: theorem name, statement, Lean version
proofcheck audit my-proof       # full audit, verdict + exit code
proofcheck check my-proof       # terse CI gate: one line + exit code
```

Example output on a clean artifact:

```text
$ proofcheck audit examples/clean-proof
proofcheck audit examples/clean-proof
Lean files scanned: 1
Claim: two_plus_two (claim.json)

P1 NO-SORRY                     PASS [HIGH] no sorry/admit/sorryAx in 1 Lean file(s)
P2 NO-NATIVE-DECIDE             PASS [MEDIUM] no native_decide / trustCompiler / implemented_by
P3 AXIOM-INVENTORY              PASS [HIGH] static inventory: no non-standard axiom evidence; standard axioms assumed: propext, Classical.choice, Quot.sound (full inventory needs --recheck with a Lean toolchain).
P4 STATEMENT-MATCHES-CLAIM      PASS [HIGH] statement of "two_plus_two" matches claim.json (whitespace-normalized).
       - Main.lean:4: theorem two_plus_two : 2 + 2 = 4
P5 TOOLCHAIN-PINNED             PASS [MEDIUM] lean-toolchain pins leanprover/lean4:v4.33.1.
P6 CHECKER-VERSION-KNOWN-BUGS   WARN [MEDIUM] Lean 3/4 has 23 reported soundness bugs (Bernstein snapshot version 20261125, checked 2026-11-29). A reported bug is not proof this artifact is affected - warn only.
       - source: https://cr.yp.to/proofs/falseccp.html
P7 NO-CUSTOM-AXIOM-DECL         PASS [MEDIUM] no custom axiom declarations

Verdict: VERIFIED
VERIFIED means no gaps were found by the 7 static rules - it does not prove the theorem is true; a human must read the statement.
```

And on an artifact with a `sorry` hiding in a dependency file:

```text
$ proofcheck audit examples/sorry-proof
proofcheck audit examples/sorry-proof
Lean files scanned: 2
Claim: two_plus_two (claim.json)

P1 NO-SORRY                     FAIL [HIGH] 1 sorry/admit/sorryAx hit(s) - the proof has a hole even if it builds green.
       - Dep.lean:4: sorry
P2 NO-NATIVE-DECIDE             PASS [MEDIUM] no native_decide / trustCompiler / implemented_by
P3 AXIOM-INVENTORY              FAIL [HIGH] non-standard axiom evidence: sorryAx (via sorry/admit).
       - Dep.lean:4: sorry
P4 STATEMENT-MATCHES-CLAIM      PASS [HIGH] statement of "two_plus_two" matches claim.json (whitespace-normalized).
       - Main.lean:4: theorem two_plus_two : 2 + 2 = 4
P5 TOOLCHAIN-PINNED             PASS [MEDIUM] lean-toolchain pins leanprover/lean4:v4.33.1.
P6 CHECKER-VERSION-KNOWN-BUGS   WARN [MEDIUM] Lean 3/4 has 23 reported soundness bugs (Bernstein snapshot version 20261125, checked 2026-11-29). A reported bug is not proof this artifact is affected - warn only.
       - source: https://cr.yp.to/proofs/falseccp.html
P7 NO-CUSTOM-AXIOM-DECL         PASS [MEDIUM] no custom axiom declarations

Verdict: NOT-CHECKED
VERIFIED means no gaps were found by the 7 static rules - it does not prove the theorem is true; a human must read the statement.
```

## Commands

| Command | What it does |
| --- | --- |
| `proofcheck init [dir]` | Scaffold `proofcheck.config.json` + `claim.json` in `dir` (default: current directory). Refuses to overwrite existing files. |
| `proofcheck audit <proof-dir>` | Run the 7 rules, print the table + verdict. `--json` prints the report as JSON. `--recheck` also runs `lake build` when a Lean toolchain is present. `--config <path>` adds an extra config file. |
| `proofcheck check <proof-dir>` | Same audit, one line: `VERIFIED <dir>` or `NOT-CHECKED <dir> (P1, P3)`. For CI gates. |
| `proofcheck diff --baseline <file> <proof-dir>` | Compare against an `audit --json` baseline. Exit 1 when a rule regresses from PASS to FAIL, when a new sorry appears, or when the statement or axiom set drifts. |
| `proofcheck explain [rule]` | Explain one rule (`P1`-`P7`) with its sources, or list all rules with no argument. |

Exit codes: `0` = VERIFIED (audit/check) or no regression (diff);
`1` = NOT-CHECKED / NEEDS-REVIEW, or a regression found;
`2` = input error (missing directory, invalid claim.json, unknown command).

## The 7 rules

| Rule | Severity | What it checks |
| --- | --- | --- |
| P1 NO-SORRY | HIGH | No `sorry` / `admit` / `sorryAx` in any `.lean` file except `.lake/` and `lakefile.lean`. Lean only warns on sorry, so a file can build green with a hole. |
| P2 NO-NATIVE-DECIDE | MEDIUM | No `native_decide` / `Lean.trustCompiler` / `@[implemented_by]` unless disclosed in claim.json or config. |
| P3 AXIOM-INVENTORY | HIGH | No non-standard axiom evidence: no `sorryAx` (a sorry in source puts it in the axiom set) and no used custom axiom. The standard set is `propext`, `Classical.choice`, `Quot.sound`. |
| P4 STATEMENT-MATCHES-CLAIM | HIGH | The theorem statement extracted from the file matches claim.json after whitespace normalization. A proof can be correct and still prove a weaker statement under the same name. |
| P5 TOOLCHAIN-PINNED | MEDIUM | A `lean-toolchain` file exists and matches the version in claim.json; a pinned Mathlib revision in claim.json must appear in the lakefile. |
| P6 CHECKER-VERSION-KNOWN-BUGS | MEDIUM, warn-only | Warns with the count of reported soundness bugs for this Lean version from the Bernstein snapshot (version 20261125). Never fails the verdict. |
| P7 NO-CUSTOM-AXIOM-DECL | MEDIUM | No self-declared `axiom` in the artifact unless it is in the claim/config allowlist. |

Verdicts: any HIGH rule fails -> NOT-CHECKED. Only MEDIUM rules fail (or a
rule is skipped, e.g. no claim.json) -> NEEDS-REVIEW. Everything passes ->
VERIFIED.

## claim.json

```json
{
  "theorem": "two_plus_two",
  "statement": "theorem two_plus_two : 2 + 2 = 4",
  "leanVersion": "leanprover/lean4:v4.33.1",
  "mathlibVersion": "56a00585",
  "allowedAxioms": [],
  "disclosedNativeDecide": false,
  "source": "link to the paper or announcement stating this theorem"
}
```

- `theorem` and `statement` are required. The statement is the theorem as
  announced - proofcheck compares it with the statement in the file.
- `leanVersion` is the `lean-toolchain` line the artifact must pin.
- `mathlibVersion` is optional; when set, the lakefile must record that
  revision.
- `allowedAxioms` lists custom axioms the project discloses on purpose.
- `disclosedNativeDecide` records that native evaluation is used on purpose.

## `audit --recheck`

Static scanning is the core and runs everywhere. `--recheck` is a bonus: when
`lean` / `lake` are on PATH, proofcheck also runs `lake build` in the
artifact directory and reports pass/fail. When no toolchain is present it
skips cleanly with a note and never fails the audit for that. proofcheck
never runs code from the artifact itself: `--recheck` only calls `lean` /
`lake` on files you point it at.

## Examples

Synthetic fixtures in `examples/` (see `examples/README.md` for the full
table):

| Fixture | Verdict | Why |
| --- | --- | --- |
| clean-proof | VERIFIED | Statement matches, toolchain pinned, no sorry, no custom axiom. |
| sorry-proof | NOT-CHECKED | A `sorry` hides in `Dep.lean`, a dependency file (P1, P3). |
| statement-mismatch | NOT-CHECKED | The file proves an instance; the claim announces a general statement (P4). |
| native-decide-proof | NEEDS-REVIEW | Undisclosed `native_decide` (P2). |
| custom-axiom-proof | NOT-CHECKED | A false custom axiom is declared and used (P3, P7). |

## Why this exists

Three facts, all verified live on 2026-11-29:

- Bernstein's "False computer-checked proofs" (version 20261125,
  cr.yp.to/proofs/falseccp.html) lists reported soundness bugs by checker:
  HOL Light 3, Mizar 7, Metamath 9, Isabelle 20, Lean 3/4 23, HOL98/HOL4
  24, Coq/Rocq 111. These are bugs *reported*, not the total that exist,
  and a bug can be shared between checkers.
- The Lean manual ("Validating a Lean Proof", lean-lang.org) says the blue
  check-mark still shows when a dependency uses `sorry` - only
  `#print axioms` reveals `sorryAx`. It counts unreviewed AI-generated
  proofs as the malicious case.
- de Moura: "Proof assistants guarantee that proofs are correct, but
  correctness alone is not enough. Someone has to read the theorem
  statements and confirm they capture the intended mathematics."

No existing tool turns that audit into a runnable check: Lean itself is the
checker, `leanchecker` re-checks independently, and the guides are text.
proofcheck is the CLI that runs the 3-fact audit with a verdict and an exit
code.

## Where rivals beat us

- The Lean kernel and `#print axioms` are the final source of truth.
  proofcheck only reads their results (or scans statically when no
  toolchain is present). It does not replace the checker.
- `leanchecker` replays compiled results through the kernel independently
  of Lean - stronger as a second checker. proofcheck v0.1.0 does not do
  multi-checker verification; that is on the roadmap.
- The andrew.ooo 3-fact guide and the Lean manual go deeper on independent
  reproduction and on reading a statement like an expert. proofcheck only
  automates the part a machine can do; reading the statement is still a
  human's job.
- proofcheck does not judge whether a theorem is true. VERIFIED means no
  gaps were found by the 7 static rules - nothing more.

## Honest limits

- A VERIFIED verdict is not "this theorem is true". It is "no gaps found
  by the 7 static rules". A human must still read the statement.
- Statement comparison is textual (whitespace-normalized). It can miss a
  subtle semantic difference, so the diff prints both sides for a human
  to read.
- The soundness-bug snapshot is frozen at Bernstein version 20261125. New
  bugs reported after that date are not in it, and P6 warns only.
- Checkers share bugs, and a checker bug can in principle let a false
  statement through every checker. Multi-checker runs are a roadmap item,
  not in v0.1.0.
- proofcheck never promises to catch every fake proof. It reports the
  evidence its 7 rules find.
- proofcheck makes no claim about any real mathematical claim (Riemann,
  discrete logarithm, or any other). It audits only the artifact it is
  given.

## Roadmap

- Multi-checker: replay through `leanchecker` as a second checker.
- SARIF output for CI integrations.
- `#print axioms` parsing in `--recheck` for a real axiom inventory.
- Statement diff that flags domain and inequality-direction changes.

## Development

```sh
npm install
npm run build
npm test          # unit + e2e
npm run test:live # live smoke (needs network; soft-skips offline)
npm run lint      # eslint + prettier
node scripts/preflight.js
```

## License

MIT. See [LICENSE](LICENSE).
