import "dotenv/config";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { recommendationSchema } from "../src/lib/openai";
import {
  getLLMConfig,
  getLLMTimeoutMs,
  requireLiveEndpoint,
} from "../src/lib/llm-config";

const db = new PrismaClient();
async function main() {
  if (!process.env.OPENAI_API_KEY?.trim())
    throw new Error(
      "Live verification blocked: add OPENAI_API_KEY to .env, restart the local server, then rerun npm run verify:live.",
    );
  const config = getLLMConfig();
  requireLiveEndpoint(config.endpoint);
  const origin = process.env.NEXTAUTH_URL ?? "http://127.0.0.1:3000";
  if (!["127.0.0.1", "localhost"].includes(new URL(origin).hostname))
    throw new Error("Verification only supports the local demo server.");
  const invoice = await db.invoice.findUniqueOrThrow({
    where: { invoiceNumber: "INV-002" },
  });
  if (invoice.status !== "Pending")
    throw new Error(
      "INV-002 must be Pending for this verification; existing human decisions will not be reset.",
    );
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`${origin}/login`);
    await page.getByLabel("Work email").fill("finance@demo.com");
    await page.getByLabel("Password", { exact: true }).fill("demo1234");
    await page.getByRole("button", { name: "Open FinanceOS" }).click();
    await page
      .getByRole("heading", { name: "A clearer view of payables." })
      .waitFor();
    const start = Date.now();
    const response = await page.request.post(`${origin}/api/invoices/triage`, {
      headers: { Origin: origin },
      data: { invoiceId: invoice.id },
      timeout: getLLMTimeoutMs() + 20000,
    });
    if (!response.ok())
      throw new Error(
        `Live triage failed (HTTP ${response.status()}): ${(await response.json()).message ?? "Check local server logs."}`,
      );
    const result = await response.json();
    assert.equal(
      result.metadata?.endpoint,
      config.endpoint,
      "Server endpoint differs; restart it before verifying.",
    );
    assert.equal(
      result.metadata?.model,
      config.model,
      "Server model differs; restart it before verifying.",
    );
    assert.equal(
      result.metadata?.responseModel,
      config.model,
      "Provider returned an unexpected model.",
    );
    assert.ok(result.metadata?.responseId);
    const advice = recommendationSchema.parse(result.data);
    const saved = await db.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });
    assert.equal(saved.status, "Pending");
    assert.equal(saved.aiRecommendation, advice.recommendation);
    assert.equal(saved.aiRationale, advice.rationale);
    const audit = await db.auditLog.findUniqueOrThrow({
      where: { id: result.auditId },
    });
    assert.equal(audit.entityId, invoice.id);
    assert.equal(audit.action, "AI_TRIAGE");
    assert.ok(audit.timestamp.getTime() >= start);
    const recorded = JSON.parse(audit.newValue!);
    assert.equal(recorded.model, config.model);
    assert.equal(recorded.endpoint, config.endpoint);
    assert.equal(recorded.responseId, result.metadata.responseId);
    await mkdir("verification", { recursive: true });
    await writeFile(
      "verification/live-llm.json",
      JSON.stringify(
        {
          verifiedAt: new Date().toISOString(),
          ...result.metadata,
          auditId: audit.id,
          promptVersion: recorded.promptVersion,
          invoiceNumber: "INV-002",
          latencyMs: Date.now() - start,
          timeoutMs: getLLMTimeoutMs(),
          advice,
          statusRemainedPending: true,
          recommendationPersisted: true,
          auditPersisted: true,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "Real provider triage verified and persisted. Human approval was not performed. Evidence: verification/live-llm.json",
    );
  } finally {
    await browser.close();
  }
}
main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
