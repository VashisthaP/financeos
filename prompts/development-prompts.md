---
title: Development prompts and implementation journey
description: A curated record of the candidate's actual FinanceOS build requests and resulting decisions
---

## How to read this record

The quotations below are actual candidate prompt excerpts from the development
conversation, grouped chronologically. Quoted spelling and technical names are
retained where useful. The outcome paragraphs were written afterward to explain
what was implemented and where the final design differs from the initial request.
They are not presented as additional historical candidate prompts.

The initial context referred to a private assessment document. That document is
not reproduced here. The selected scope was Process 1: Invoice Exception Triage,
implemented as a local browser application with human-controlled decisions.

## 1. Establish context before generating code

Candidate prompt excerpt:

> Read this entire file. Acknowledge that you understand the FinanceOS Process 1
> (Invoice Exception Triage) specification, tech stack, and step-by-step
> instructions. Do not generate code yet, just reply 'Context loaded. Ready for Step 1.

The request established the use case and staged workflow before implementation.
The starting stack was Next.js 14, TypeScript, Tailwind, Prisma/SQLite, NextAuth,
and OpenAI. Finance requirements included PO matching, readable AI rationales,
human overrides, decision persistence, and an operations dashboard.

## 2. Build and seed the foundation

Candidate prompt:

> Using the master context in @copilot_prompts.md, generate the initial project
> setup. Provide the terminal commands to initialize a Next.js 14 app with
> TypeScript, Tailwind, Prisma, NextAuth, and OpenAI SDK. Then, generate the
> complete `prisma/schema.prisma` and `prisma/seed.ts` files using the exact schema
> and seed data provided in @seed.ts. Include the bcrypt hashing for the demo user.

Follow-up excerpt:

> everything should be on local. nothing should be deployed to production.
> this is an assignment for me and i need to complete this assignment.
> Please run and seed whatever is needed for the requirement.

The implementation uses migrations and a repeatable seed with 10 POs, 15
invoices, and a bcrypt-hashed demo user. Two schema corrections were necessary:
an invalid submitted PO reference cannot itself be a foreign key, and the
invoice audit relation needed its missing reverse relation. The final schema
keeps raw `poNumber` separate from matched `poId`, and preserves referential
integrity rather than disabling it. AI outputs are not fabricated during seeding.

## 3. Externalize prompts and implement the LLM service

Candidate prompt:

> Generate `src/lib/openai.ts` and `src/lib/prompt-loader.ts`. The prompt loader
> should read the `.txt` files from the `/prompts` directory and replace
> `{{variables}}` with actual data. The OpenAI service should call `gpt-4o-mini`
> with `response_format: { type: 'json_object' }`, include a 10-second timeout,
> and return a typed response or a graceful fallback object if the API fails.

The loader rejects missing substitutions and loads only approved runtime
templates. The service validates JSON structure and allowed values before
persistence. Timeout, malformed output, rate limiting, and missing credentials
produce an explicit manual-review state rather than a pretend recommendation.
The final model/provider changed later; the SDK and ten-second deadline remain.

## 4. Implement authentication and business APIs

Candidate prompt:

> Generate the following API routes in `src/app/api/`:
>
> 1. `auth/[...nextauth]/route.ts`: Credentials provider for the demo user.
> 2. `dashboard/route.ts`: GET stats (total exceptions, override rate, status breakdown).
> 3. `invoices/route.ts`: GET (list with filters), POST (create invoice + auto-match against PO).
> 4. `invoices/triage/route.ts`: POST. Takes an invoice ID, loads data, calls the OpenAI service with the prompt templates, saves the AI recommendation to the DB, and logs an 'AI_TRIAGE' audit entry.
> 5. `invoices/[id]/route.ts`: PATCH. Allows a human to override the AI decision. Must log a 'HUMAN_OVERRIDE' entry in the AuditLog with old and new values.

The APIs require authentication and validate input. Human decisions and audit
records commit together. Version checks prevent stale browser updates or slow
AI responses from overwriting a newer human decision. AI triage does not change
the invoice's status to Approved.

## 5. Build the Finance-facing review experience

Candidate prompt:

> Generate the UI using shadcn/ui concepts (Card, Button, Table, Badge, Textarea, Toast). Create:
>
> 1. `src/app/(auth)/login/page.tsx`: Simple login form.
> 2. `src/app/(dashboard)/layout.tsx`: Sidebar navigation and auth protection.
> 3. `src/app/(dashboard)/page.tsx`: Dashboard with 4 stat cards and a status breakdown.
> 4. `src/app/(dashboard)/invoices/page.tsx`: Filterable table of invoices. Each row has a 'Triage' button that triggers the `/api/invoices/triage` route and shows a loading state.
> 5. `src/app/(dashboard)/invoices/[id]/page.tsx`: Detail view showing invoice data on the left, and an AI Recommendation Card on the right with 'Approve', 'Escalate', 'Reject' buttons and an 'Override Reason' textarea.

The UI emphasizes the user's next action, loading and empty states, rationale,
and human control. It uses local components following those UI concepts rather
than claiming every component was installed from the shadcn registry. The fourth
dashboard metric measures average resolution time. Manual-only decisions and
overrides require explanatory notes.

## 6. Make the architecture and trade-offs reviewable

Candidate architecture prompt:

> Generate a valid Draw.io XML diagram for `docs/architecture.drawio`. The diagram
> must use swimlanes or clear layers showing: Frontend (Next.js), Backend API,
> Database (SQLite/Prisma), External Services (OpenAI, NextAuth). Include numbered
> arrows showing the data flow: 1. User uploads/selects invoice, 2. Backend matches
> PO, 3. Backend loads prompt template, 4. Backend calls OpenAI with JSON mode,
> 5. AI response saved to DB, 6. Human reviews and overrides, 7. Audit log created.
> Make it clean and readable for a non-technical Finance stakeholder. Output ONLY
> the raw XML code block.

Candidate documentation prompt:

> Generate `README.md` with setup instructions, env vars (`OPENAI_API_KEY`,
> `NEXTAUTH_SECRET`, `DATABASE_URL`), and demo credentials. Then generate
> `docs/design-decisions.md` (300-500 words) explaining 4 key trade-offs:
> 1. Next.js full-stack vs separated frontend/backend, 2. SQLite vs PostgreSQL for
> demo speed, 3. Externalized prompts vs hardcoded, 4. Why AI is an assistant
> (no auto-approve) to satisfy Finance control requirements.

The final diagram is available as editable Draw.io XML and an exported PNG.
It clarifies that NextAuth actually runs inside the local Next.js application,
not as an external identity provider. NVIDIA replaces OpenAI as the hosted
inference service. The design-decisions document stays within the requested
word range and explains the scope and reliability trade-offs.

## 7. Close the gaps before claiming readiness

Candidate prompt:

> finish all requried features and verify a real llm call. Also give me the
> limitations and confirmations accoridngly.

The remaining features were PDF upload and corrections to existing invoice
fields. PDF text is extracted locally, suggestions require human confirmation,
and the original document is retained in SQLite. Scans use manual entry, not
undisclosed OCR. Corrections rematch the PO, invalidate active advice and
decisions, and preserve history. Browser checks exercise these paths alongside
authentication, stale updates, failures, and audit persistence.

## 8. Use available provider credentials and resolve real inference failure

Candidate prompt:

> i have API key from the nvidia build. can we use that? short answer?

Later candidate excerpt:

> can you change this by your own. Here is the following model I want to use.

The supplied example selected `z-ai/glm-5.3-flash` at NVIDIA's OpenAI-compatible
endpoint. No API key or credential-bearing code is reproduced in this portfolio.

Candidate follow-up excerpt:

> how can we fix this Ai triage then? this has to be fixed before we send the mail.

Diagnostic controls showed that the endpoint could return immediate errors but
GLM inference stalled in both Node and curl. Simply rotating a key or extending
the timeout did not solve it. Copilot identified a working NVIDIA model,
`nvidia/nemotron-3.5-bolt-e4b`, and changed the configuration during the requested
debugging work. This was an implementation decision, not the model named in the
candidate's earlier prompt. The original ten-second limit was restored.

## 9. Refine the prompt against observed failures

This step is an annotated implementation outcome, not a newly invented candidate
prompt. A first real evaluation with the working model matched 12/15 expected
labels. Closed-PO cases and a known vendor without a PO exposed weaknesses in
the evidence and policy wording. The refinement added explicit vendor-known
evidence and ordered rejection/escalation rules.

The final v2 run matched 15/15 labels, returned responses in roughly 0.7-1.3
seconds, and preserved Pending status. The API still calls the model and stores
its validated response; matching rules do not replace the LLM. The
[iteration notes](iteration-notes.md) connect those changes to the recorded
[evaluation](../verification/seed-evaluation.json).

## Final scope and limitations

Application hosting, PDF extraction, and storage remain local. Inference sends
synthetic invoice evidence to NVIDIA and needs internet access and a valid key.
PDFs have size/page limits, scans need manual entry, and production deployment,
SSO, multi-tenancy, and the other two Finance processes are outside scope.
The small supplied evaluation demonstrates the implemented workflow, not
general production accuracy or permanent provider availability.
