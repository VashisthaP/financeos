---
title: FinanceOS prompt portfolio
description: Candidate development requests, live invoice prompts, and evidence of prompt iteration
---

## Start here

This folder separates two kinds of prompts: the requests used to direct the
AI-assisted development of FinanceOS, and the runtime prompts that the finished
application sends to the inference provider.

| Material                                                     | What to review                                              |
|--------------------------------------------------------------|-------------------------------------------------------------|
| [Development prompts](development-prompts.md)                 | The candidate's staged requests and their implemented scope  |
| [Prompt iteration and evaluation](iteration-notes.md)         | What failed, what changed, and how the change was checked     |
| [Current system prompt](invoice-triage-system.txt)            | Ordered Finance policies and structured output requirements  |
| [Current user template](invoice-triage-user.txt)               | Invoice evidence, PO match, vendor recognition and flags     |
| [Archived system prompt v1](history/invoice-triage-system-v1.txt) | The earlier wording before the live evaluation corrections |
| [Archived user template v1](history/invoice-triage-user-v1.txt) | Evidence supplied before explicit vendor recognition        |

## Authorship and provenance

The development history is a curated record of Pratyush Vashistha's actual
requests to GitHub Copilot during the build. Quoted prompts are excerpts from
those requests, with surrounding chat formatting removed. Explanations of
implementation choices and observed results are retrospective annotations, not
additional prompts claimed to have been written at the time.

The candidate directed scope, the staged build, local-only operation, and the
request to resolve missing features and verify real inference. Copilot assisted
with implementation, debugging, model comparison, prompt refinement, and checks.
This portfolio describes that collaboration rather than claiming unaided authorship.
Credentials, private assessment text, internal assistant instructions, and raw
session logs are deliberately excluded.

## Runtime boundary

Only `invoice-triage-system.txt` and `invoice-triage-user.txt` are loaded by the
application. The loader uses an explicit filename allowlist. This README,
development history, and archived templates are reviewer documentation; they are
not sent to the LLM and do not alter invoice decisions.

The active runtime version is v2. Successful triage records its prompt
version, requested model, provider response model, endpoint, and response ID in
the audit log. The application uses NVIDIA-hosted
`nvidia/nemotron-3.5-bolt-e4b` through the OpenAI SDK, with a ten-second deadline
and a human decision required after every recommendation.

## Suggested interview walkthrough

1. Review the staged [development requests](development-prompts.md).
2. Compare the archived v1 prompt with the current ordered policies.
3. Read the known-vendor and closed-PO cases in [iteration notes](iteration-notes.md).
4. Inspect the [live evaluation](../verification/seed-evaluation.json) and [single-call evidence](../verification/live-llm.json).
5. Demonstrate a human override and its audit entry in the local application.

The final recorded evaluation matched all 15 supplied labels. This is a small
synthetic dataset, not evidence of general accuracy or guaranteed future latency.
