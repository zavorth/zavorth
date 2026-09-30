---
name: test-driven-development
description: Enforce test-first change work with honest red flags and proof.
version: 1.0.0
---

# Test-Driven Development

Every behavior change enters through a failing test first. If the test was
never seen failing, it does not test the right thing.

## When to Use

Use this skill for any code change, bug fix, or feature where correctness
must be demonstrated rather than asserted.

## Prerequisites

A runnable test command in the project, and a way to create a named test for
the intended behavior.

## How to Run

1. Write the failing test for the smallest next behavior (red).
2. Write the smallest code change that flips it (green). Cheating in this
   step is allowed; hard-coding to pass is a valid green.
3. Reshape the code without changing behavior (refactor), tests green
   throughout.

## Quick Reference

- Red before write.
- Green by any lawful means.
- Refactor only with a green belt.

## Procedure

1. **Name the next behavior.** One observable outcome, not a subsystem. A
   change with no failing test is deleted and re-entered through one. Done
   when: a test exists that fails for the named reason and nothing else.
2. **Watch the failure.** Run the exact test and read the actual vs expected
   output. Done when: the failure message names the intended behavior, not a
   surrounding error.
3. **Make it pass honestly small.** Vertical tracer bullet through all
   layers; defer elegance. Done when: the test turns green in isolation.
4. **Run the suite.** Done when: no neighbor test regressed.
5. **Refactor with the net up.** Remove duplication, rename, restructure —
   no behavioral change between green runs. Done when: the same tests stay
   green with the new shape.
6. **Repeat per behavior.** Feature complete means every declared behavior
   has one own failing-first test. Done when: deleting any single behavior
   change breaks exactly one test.

## Pitfalls

- Writing a test after a passing implementation proves coverage of memory,
  not of requirement.
- Horizontal layer-at-a-time work hides integration failures until the end.
- Large ambiguous refactorings during green break the safety net the loop
  depends on.

## Verification

- [ ] Every new behavior's test was observed failing before the fix.
- [ ] Suite is green after each step, not just at the end.
- [ ] A final full run confirms zero regressions.
