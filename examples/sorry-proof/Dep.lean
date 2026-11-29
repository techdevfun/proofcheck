/-- A dependency file with a hole. `sorry` in a dependency is just as fatal
    as one in the main file: the compiled axiom set gains sorryAx. -/
theorem helper_lemma : 1 + 1 = 2 := by
  sorry
