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

const expected = [
  "approve",
  "escalate",
  "approve",
  "reject",
  "approve",
  "escalate",
  "approve",
  "escalate",
  "reject",
  "approve",
  "reject",
  "approve",
  "reject",
  "escalate",
  "escalate",
];
const db = new PrismaClient();
async function main() {
  const config = getLLMConfig();
  requireLiveEndpoint(config.endpoint);
  if (!process.env.OPENAI_API_KEY)
    throw new Error("Configure your provider key locally first.");
  const origin = process.env.NEXTAUTH_URL ?? "http://127.0.0.1:3000";
  if (!["localhost", "127.0.0.1"].includes(new URL(origin).hostname))
    throw new Error("Only local verification is supported.");
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`${origin}/login`);
    await page.getByLabel("Password", { exact: true }).fill("demo1234");
    await page.getByRole("button", { name: "Open FinanceOS" }).click();
    await page
      .getByRole("heading", { name: "A clearer view of payables." })
      .waitFor();
    const results = [];
    for (let index = 0; index < expected.length; index++) {
      const invoiceNumber = `INV-${String(index + 1).padStart(3, "0")}`;
      const invoice = await db.invoice.findUniqueOrThrow({
        where: { invoiceNumber },
      });
      assert.equal(
        invoice.status,
        "Pending",
        `${invoiceNumber} already has a human decision; it will not be reset.`,
      );
      const start = Date.now();
      const response = await page.request.post(
        `${origin}/api/invoices/triage`,
        {
          headers: { Origin: origin },
          data: { invoiceId: invoice.id },
          timeout: getLLMTimeoutMs() + 20000,
        },
      );
      assert.equal(response.status(), 200, `${invoiceNumber}: triage failed`);
      const result = await response.json();
      const advice = recommendationSchema.parse(result.data);
      assert.equal(result.metadata.model, config.model);
      assert.equal(result.metadata.endpoint, config.endpoint);
      const stored = await db.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
      });
      assert.equal(stored.status, "Pending");
      assert.equal(stored.aiRecommendation, advice.recommendation);
      const audit = await db.auditLog.findUniqueOrThrow({
        where: { id: result.auditId },
      });
      assert.equal(audit.action, "AI_TRIAGE");
      const entry = {
        invoiceNumber,
        expected: expected[index],
        actual: advice.recommendation,
        matches: advice.recommendation === expected[index],
        latencyMs: Date.now() - start,
        rationale: advice.rationale,
        responseId: result.metadata.responseId,
        promptVersion: JSON.parse(audit.newValue!).promptVersion,
      };
      results.push(entry);
      console.log(JSON.stringify(entry));
    }
    const report = {
      verifiedAt: new Date().toISOString(),
      ...config,
      total: results.length,
      matched: results.filter((r) => r.matches).length,
      allStatusesRemainedPending: true,
      results,
    };
    await mkdir("verification", { recursive: true });
    await writeFile(
      "verification/seed-evaluation.json",
      JSON.stringify(report, null, 2) + "\n",
    );
    assert.equal(
      report.matched,
      report.total,
      "Not all seed recommendations matched Appendix A2; inspect evaluation results.",
    );
    console.log(
      "All 15 real-model recommendations match Appendix A2; human approval was not performed.",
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
