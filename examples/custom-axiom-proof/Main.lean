/-- A self-declared axiom makes the proof vacuous: with a false axiom you
    can prove anything. The axiom is declared here AND used below, so both
    P7 (undeclared custom axiom) and P3 (non-standard axiom in use) fail. -/
axiom magic_eq : 2 + 2 = 5

theorem uses_magic : 2 + 2 = 5 := magic_eq
