# sorry-proof

Synthetic fixture. Expected verdict: NOT-CHECKED (P1, P3 fail).

- Same main theorem as clean-proof, but the dependency file `Dep.lean`
  contains a `sorry`. Lean only warns on sorry, so this artifact still
  builds green. A `sorry` anywhere in the artifact puts `sorryAx` in
  the compiled axiom set, so P3 fails with P1.
