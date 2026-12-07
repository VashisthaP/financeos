---
title: FinanceOS design decisions
description: Four trade-offs behind a local, human-led invoice triage demonstration
---

## Next.js full-stack instead of separate applications

Next.js 14 App Router hosts pages and API routes in one TypeScript project.
Separate applications would permit independent scaling but introduce cross-origin
configuration, duplicate types, and two development processes. Shared validation
and one local origin simplify the assessment demo. API routes remain boundaries
for later service extraction. NextAuth Credentials runs locally. The requested framework version is retained
for the assignment, not endorsed for production deployment.

## SQLite instead of PostgreSQL

SQLite removes database installation and administration from the live-demo path.
Prisma migrations and a repeatable seed provide ten purchase orders, fifteen
invoices, and a bcrypt-hashed analyst account. Transactions keep human decisions
and audit records consistent. PostgreSQL would suit concurrent analysts, managed
backups, and larger workloads better; SQLite's write concurrency is intentionally
accepted for a single-user demonstration. Monetary values retain the requested
Float schema, with input restricted to two decimal places; a production migration
should use integer minor units or fixed-precision decimal storage. Submitted PO
references remain separate from matched foreign keys so invalid references can
be investigated rather than rejected by database constraints. A resolution
timestamp supports the required timing metric, and the missing invoice audit
relation is completed without removing referential integrity. Original PDFs are
stored transactionally in SQLite rather than requiring a separate storage service.

## Externalized prompts instead of hardcoded strings

Versioned system and user templates live under the prompts directory. Finance
reviewers can inspect the decision criteria without reading route handlers.
Single-pass substitution rejects missing variables and avoids interpreting
placeholder-like text inside invoice data. The model receives JSON-encoded
evidence with instructions to treat it as data. JSON mode alone is insufficient:
runtime validation checks recommendation values, confidence bounds, and flags
before anything becomes an AI decision. A configurable deadline and disabled retries
bound waiting time. Timeouts, malformed responses, and rate limits return an
explicit manual-review state, not a fabricated recommendation. The selected model
is NVIDIA-hosted nvidia/nemotron-3.5-bolt-e4b through the OpenAI SDK. GLM serving
timed out; Nemotron returned real invoice JSON within the original ten-second
deadline. Provider metadata is audited; storage stays local. Prompt v2 makes
vendor recognition explicit and prioritizes closed-PO rejection. A real run
matched all fifteen seed labels, not a guarantee beyond this synthetic dataset.

## AI assists; humans control payment decisions

AI triage only records advice. It never changes invoice status to Approved.
Analysts review the rationale, choose a decision, and explain overrides or
manual-only reviews. Timestamped audit entries preserve both the previous and
new values. Version checks prevent a slow AI response from overwriting a
concurrent human decision. Override rate measures disagreement among reviewed
invoices with AI advice, excluding manual-only cases. This supports prompt improvement. Scope deliberately excludes processes
two and three, production deployment, SSO, and multi-tenancy. PDF uploads extract
text locally and require human confirmation. Fields the local patterns miss, including
scanned pages and uploaded images (JPG, PNG), are read by an optional Nemotron vision model; without it scans use
manual entry. Source corrections invalidate active advice and decisions while preserving
the original document and audit history. Size, page and processing limits keep
document intake bounded for the local demonstration.
