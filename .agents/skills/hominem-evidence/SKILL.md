---
name: hominem-evidence
description: Decide what evidence proves a change is complete, and produce the completion report before reporting work done. Use before ending any turn that changed code, config, docs, or infrastructure in this repo — this is the mandatory validation standard referenced by AGENTS.md.
---

# Hominem evidence standard

A change is complete only when validation proves the behavior or artifact that
changed, in the environment where it matters. Choose evidence for the change's
risk. Type checks, linting, builds, and unrelated tests are supporting evidence
— they do not prove user interaction, visual layout, an external side effect,
or a deployment outcome.

## Minimum evidence by change

| Change                       | Evidence                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| Documentation                | Whitespace, links changed by the edit, headings, read-through                                      |
| Pure computation or contract | Focused test for the changed input/output                                                          |
| Refactor                     | Focused behavior tests, plus the typecheck/build proving the public boundary                       |
| API or RPC                   | Targeted integration test of the request/response contract                                         |
| User-visible or interactive  | Test acceptance-criteria states/transitions on target device or browser                            |
| Constrained composition      | Check complete layout at the smallest supported viewport/device/container named by the owning docs |
| Database change              | Apply migration in the supported environment; verify schema and affected behavior                  |
| External write               | Check resulting external state; confirm target, identity, outcome                                  |
| Deployment                   | Verify resolved target and final remote deployment state                                           |
| Framework/library capability | Prove the exact capability with a small test before building on it                                 |

This table is a floor; demand more evidence when risk requires it.

## Behavior rules

- A control that renders is not validated until its action and resulting state
  are observed. Check every acceptance state: entry, active, focused, loading,
  cancellation, failure, return, recovery. If a control/outcome cannot be
  observed reliably, fix or report the testability gap; don't use a fuzzy
  assertion.
- Before composing a constrained surface, prove the full composition fits at
  the smallest supported viewport/device/container in the owning docs. If the
  chosen primitive can't meet approved behavior within those constraints, stop
  and report the limitation; don't improvise different product behavior.

## Failed or unavailable checks

- **Failed**: fix or report it; the change is not complete.
- **Skipped/unavailable**: behavior stays unverified; not complete.
- **Ambiguous, stale-build, or non-targeted**: re-run a targeted check.
- **Not applicable**: state why.

Never call work complete, mark acceptance tests passed, or claim a result from a
check that didn't exercise the changed behavior. For ordered browser matrices,
keep passed tests, explicit harness skips, and unrun dependent scenarios
distinct. Keep screenshot, DOM snapshot, console/network capture, and durable
API correlation with the scenario artifact. If a browser test fails before
exercising the intended state (e.g. SSR boot failure), fix or classify that
runtime problem and rerun before treating the assertion as evidence.

## Completion report

```markdown
## Validation

- Scope:
- Command or flow:
- Environment:
- Observed result:
- Artifacts:
- Unverified:
```

Name the evidence, its scope, and anything unverified. Never replace evidence
with an assumption.
