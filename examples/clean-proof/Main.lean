/-- A minimal clean proof artifact for proofcheck.
    The main theorem is stated exactly as claim.json records it,
    the toolchain is pinned, and no sorry or custom axiom appears. -/
theorem two_plus_two : 2 + 2 = 4 := rfl

/-- A second theorem that uses only a standard axiom (Classical.choice,
    via Classical.em). The static scan cannot prove the axiom set by
    itself; run `audit --recheck` with a Lean toolchain for the full
    `#print axioms` inventory. -/
theorem classical_choice_example (p : Prop) [Decidable p] : Or p (Not p) :=
  Classical.em p
