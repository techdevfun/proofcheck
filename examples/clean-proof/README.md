# clean-proof

Synthetic fixture. Expected verdict: VERIFIED.

- Main theorem `two_plus_two` stated exactly as claim.json records it.
- Toolchain pinned (`leanprover/lean4:v4.33.1`).
- No sorry, no custom axiom, no native evaluation.
- The second theorem uses only a standard axiom (`Classical.choice`
  via `Classical.em`). The static scan cannot prove the axiom set by
  itself; run `audit --recheck` with a Lean toolchain for the full
  `#print axioms` inventory.
