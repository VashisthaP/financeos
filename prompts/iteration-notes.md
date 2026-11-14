---
title: Invoice prompt iteration and live evaluation
description: Evidence-based changes from runtime prompt v1 to v2
---

## Baseline and current versions

The archived [system v1](history/invoice-triage-system-v1.txt) and
[user v1](history/invoice-triage-user-v1.txt) are exact copies of the runtime
templates in local commit `d18caab`. Current runtime files contain v2, introduced
in commit `fb94403`. This preserves the actual evolution instead of presenting
the final wording as the starting point.

The development sequence and candidate requests are documented separately in
[development prompts](development-prompts.md). This page describes Copilot-assisted
debugging and prompt refinement outcomes.

## Separate provider failure from prompt quality

The selected GLM model did not return a response within either the original
ten-second or temporary 60-second deadline. Streaming and native curl controls
also stalled. The same endpoint returned immediate errors for invalid requests,
and the same credential worked with NVIDIA Nemotron. This isolated a model-serving
problem rather than proving a problem in authentication, PDF parsing, or SQLite.

The configured model changed explicitly to `nvidia/nemotron-3.5-bolt-e4b`; no
silent provider fallback was added. A real invoice JSON response established
connectivity. Evaluating invoice decisions was the next, separate check.

## Why v1 needed refinement

The first live seed run matched 12/15 expected recommendations. Its aggregate
result was observed during development; the initial JSON report was replaced by
the final evaluation, so it is not offered as a separately retained report.
The actual v1 templates remain available above.

| Case    | Observed v1 issue                              | v2 correction                                          |
|---------|------------------------------------------------|--------------------------------------------------------|
| INV-011 | Escalated despite a closed PO and vendor mismatch | Closed-PO rejection takes priority over mismatch       |
| INV-013 | Escalated a closed PO for further review        | State that a closed PO must be recommended for rejection |
| INV-014 | Rejected a known vendor with no PO reference    | Supply explicit vendor-known evidence independently of PO match |

INV-009's initial rejection label was correct, but its rationale incorrectly
called the vendor unknown. This showed why evaluating labels alone is not enough.
The revised prompt says an absent PO match does not establish an unknown vendor
and requires the explanation to cite the actual decisive evidence.

## The v2 changes

1. Pass `vendorKnown`, calculated against the PO register, even when the submitted PO is missing or invalid.
2. Apply ordered policies: closed PO, nonexistent submitted PO, missing PO with known/unknown vendor, then other discrepancies.
3. Keep the model's output as advisory JSON with a rationale, confidence, and evidence-backed flags.
4. Use temperature zero to reduce variation for a policy-based demo. This is not a determinism guarantee.
5. Record prompt version, model, endpoint, and provider response ID alongside each saved recommendation.

No seed label is included in the inference prompt. Expected labels are used only
by the evaluation script for comparison. No post-processing rewrites a model
recommendation to make it match the expected answer.

## Recorded results and controls

The retained [v2 evaluation](../verification/seed-evaluation.json) records all
15/15 expected labels matching. Request times ranged from 694 to 1,281 ms in
that run. All 15 invoices stayed Pending; no human approval was simulated in
the real evaluation. The [single-request evidence](../verification/live-llm.json)
also verifies structured output, database persistence, and the exact audit entry.

These results concern a small synthetic assessment batch. They do not establish
accuracy on unseen invoices, calibrated confidence, or a provider latency SLA.
PDF intake, manual overrides, concurrent updates, malformed AI responses and
service failure behavior are covered separately by automated local tests.

## Reproduce carefully

Configure a valid provider key locally and start the application. Then run:

```powershell
npm run verify:live
npm run evaluate:live
```

The first command makes one real inference request; the second makes fifteen.
They may incur provider charges and append genuine AI audit events. They refuse
to reset a human-reviewed seed invoice. Fresh clones start with no AI decisions;
the retained evidence describes the recorded development run, not preloaded
recommendations for new installations.
