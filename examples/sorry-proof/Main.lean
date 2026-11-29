/-- Same main theorem as clean-proof, but the artifact depends on Dep.lean,
    which contains a sorry. Lean only warns on sorry, so this still builds
    green - the blue check-mark does not reveal the hole. -/
theorem two_plus_two : 2 + 2 = 4 := rfl
