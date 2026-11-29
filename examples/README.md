# Examples

Synthetic Lean 4 proof artifacts for trying proofcheck. Every fixture is
synthetic - none of them is a real proof artifact, and none of the
statements here is a claim about real mathematics.

| Fixture | Expected verdict | Failing rules |
| --- | --- | --- |
| clean-proof | VERIFIED | none |
| sorry-proof | NOT-CHECKED | P1, P3 |
| statement-mismatch | NOT-CHECKED | P4 |
| native-decide-proof | NEEDS-REVIEW | P2 |
| custom-axiom-proof | NOT-CHECKED | P3, P7 |

Run one with:

```sh
proofcheck audit examples/clean-proof
proofcheck audit examples/sorry-proof
```

Notes:

- The fixtures are text-scanned only in CI: no Lean toolchain is needed
  to audit them. Run `audit --recheck` on a machine with `lean` / `lake`
  installed to also run `lake build`.
- The `clean-proof` verdict is static: the scan sees no sorry, no custom
  axiom, a matching statement and a pinned toolchain. The full axiom
  inventory (via `#print axioms`) needs `--recheck`.
- The `sorry-proof` hole sits in `Dep.lean`, a dependency file, not in
  the main file. Lean only warns on `sorry`, so this artifact still
  builds green - the blue check-mark does not reveal it.
- The `statement-mismatch` proof is correct: it proves `2 + 2 = 4`.
  The claim file announces a general statement instead. Same theorem
  name, different statement - P4 fails, and a human must read both sides.
- The `custom-axiom-proof` axiom is false (`2 + 2 = 5`) on purpose: with
  a false axiom you can prove anything, which is exactly why an
  undisclosed custom axiom fails the audit.
