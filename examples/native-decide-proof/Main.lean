/-- The proof uses native_decide without disclosing it in claim.json.
    Native evaluation runs compiled code outside the kernel, so this is a
    trust assumption the reader cannot see. P2 only: NEEDS-REVIEW. -/
theorem two_plus_two : 2 + 2 = 4 := by native_decide
