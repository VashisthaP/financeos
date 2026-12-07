import { test } from "node:test";
import assert from "node:assert/strict";
import OpenAI from "openai";
import { renderPrompt, loadPrompt } from "../src/lib/prompt-loader";
import { requestTriage } from "../src/lib/openai";
import {
  getLLMConfig,
  getLLMTimeoutMs,
  requireLiveEndpoint,
} from "../src/lib/llm-config";
import { inspectInvoice } from "../src/lib/invoices";
import type { Invoice, PurchaseOrder } from "@prisma/client";

test("prompt substitution is single-pass and rejects missing variables", async () => {
  assert.equal(
    renderPrompt("{{ name }} {{name}}", { name: "$& {{other}}" }),
    "$& {{other}} $& {{other}}",
  );
  assert.throws(
    () => renderPrompt("{{missing}}", {}),
    /Missing prompt variable/,
  );
  assert.throws(
    () => renderPrompt("{{toString}}", {}),
    /Missing prompt variable/,
  );
  assert.match(await loadPrompt("invoice-triage-system"), /human/i);
});

const valid = {
  recommendation: "escalate",
  rationale: "The invoice exceeds the approved PO amount.",
  confidence: 0.9,
  flags: ["Amount exceeds PO"],
};
function completion(content: unknown) {
  return new Response(
    JSON.stringify({
      id: "test-response",
      model: "z-ai/glm-5.3-flash",
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify(content), refusal: null },
        },
      ],
    }),
    { headers: { "Content-Type": "application/json" } },
  );
}
test("NVIDIA model uses the OpenAI SDK, JSON mode and typed metadata", async (t) => {
  const originalModel = process.env.OPENAI_MODEL;
  process.env.OPENAI_MODEL = "z-ai/glm-5.3-flash";
  t.after(() => {
    if (originalModel === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = originalModel;
  });
  let calls = 0;
  const client = new OpenAI({
    apiKey: "local-test-only",
    fetch: async (_url, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, "z-ai/glm-5.3-flash");
      assert.equal(body.max_tokens, 1024);
      assert.equal(body.stream, false);
      assert.equal(body.temperature, 0);
      assert.deepEqual(body.response_format, { type: "json_object" });
      assert.deepEqual(
        body.messages.map((m: { role: string }) => m.role),
        ["system", "user"],
      );
      return completion(valid);
    },
  });
  assert.deepEqual(await requestTriage("system", "invoice", client), {
    ok: true,
    data: valid,
    metadata: {
      ...getLLMConfig(),
      responseModel: "z-ai/glm-5.3-flash",
      responseId: "test-response",
    },
  });
  assert.equal(calls, 1);
});
test("provider configuration preserves explicit overrides and live verification rejects mocks", () => {
  assert.equal(getLLMTimeoutMs({}), 10000);
  assert.equal(getLLMTimeoutMs({ LLM_TIMEOUT_MS: "60000" }), 60000);
  for (const value of ["0", "NaN", "Infinity", "120001", "1.5"]) {
    assert.throws(
      () => getLLMTimeoutMs({ LLM_TIMEOUT_MS: value }),
      /LLM_TIMEOUT_MS/,
    );
  }
  assert.deepEqual(getLLMConfig({}), {
    model: "nvidia/nemotron-3.5-bolt-e4b",
    endpoint: "https://integrate.api.nvidia.com/v1",
  });
  assert.deepEqual(
    getLLMConfig({
      OPENAI_MODEL: "gpt-4o-mini",
      OPENAI_BASE_URL: "https://api.openai.com/v1/",
    }),
    { model: "gpt-4o-mini", endpoint: "https://api.openai.com/v1" },
  );
  assert.doesNotThrow(() =>
    requireLiveEndpoint("https://integrate.api.nvidia.com/v1"),
  );
  assert.throws(
    () => requireLiveEndpoint("http://127.0.0.1:3101/v1"),
    /not a mock/,
  );
  assert.throws(
    () =>
      getLLMConfig({
        OPENAI_BASE_URL: "https://integrate.api.nvidia.com.evil.example/v1",
      }),
    /Unsupported/,
  );
  assert.throws(
    () =>
      getLLMConfig({
        OPENAI_BASE_URL: "https://user:secret@integrate.api.nvidia.com/v1",
      }),
    /Unsupported/,
  );
});
test("non-injected client sends the configured model to the NVIDIA endpoint", async (t) => {
  const names = ["OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL"] as const;
  const saved = names.map((name) => process.env[name]);
  process.env.OPENAI_API_KEY = "local-test-only";
  process.env.OPENAI_BASE_URL = "https://integrate.api.nvidia.com/v1";
  process.env.OPENAI_MODEL = "z-ai/glm-5.3-flash";
  t.after(() => {
    names.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  });
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      calls++;
      assert.equal(
        String(url),
        "https://integrate.api.nvidia.com/v1/chat/completions",
      );
      assert.equal(JSON.parse(String(init?.body)).model, "z-ai/glm-5.3-flash");
      return completion(valid);
    },
  );
  const result = await requestTriage("system", "invoice");
  assert.equal(result.ok, true);
  assert.equal(calls, 1);
});
test("malformed JSON, invalid recommendations, refusal and rate limits produce explicit fallback", async () => {
  for (const response of [
    new Response(
      JSON.stringify({
        id: "test-response",
        model: "z-ai/glm-5.3-flash",
        choices: [
          {
            finish_reason: "stop",
            message: { content: "not-json", refusal: null },
          },
        ],
      }),
      { headers: { "Content-Type": "application/json" } },
    ),
    new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: { content: null, refusal: "Declined" },
          },
        ],
      }),
      { headers: { "Content-Type": "application/json" } },
    ),
    completion({ ...valid, recommendation: "pay" }),
    completion({ ...valid, confidence: 2 }),
    new Response(
      JSON.stringify({
        choices: [{ finish_reason: "length", message: { content: "{" } }],
      }),
    ),
    new Response(JSON.stringify({ error: { message: "Rate limited" } }), {
      status: 429,
    }),
  ]) {
    let calls = 0;
    const client = new OpenAI({
      apiKey: "local-test-only",
      fetch: async () => {
        calls++;
        return response;
      },
    });
    const result = await requestTriage("system", "user", client);
    assert.equal(result.ok, false);
    if (!result.ok)
      assert.equal(result.message, "AI unavailable, manual triage required.");
    assert.equal(calls, 1);
  }
});
test(
  "timeout aborts at ten seconds without retries",
  { timeout: 13000 },
  async (t) => {
    const original = process.env.LLM_TIMEOUT_MS;
    process.env.LLM_TIMEOUT_MS = "10000";
    t.after(() => {
      if (original === undefined) delete process.env.LLM_TIMEOUT_MS;
      else process.env.LLM_TIMEOUT_MS = original;
    });
    let calls = 0;
    const client = new OpenAI({
      apiKey: "local-test-only",
      fetch: async (_url, init) => {
        calls++;
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        });
      },
    });
    const start = Date.now();
    assert.equal((await requestTriage("system", "user", client)).ok, false);
    assert.ok(Date.now() - start >= 9500 && Date.now() - start < 12000);
    assert.equal(calls, 1);
  },
);

test("configured timeout aborts the provider call without retries", async (t) => {
  const original = process.env.LLM_TIMEOUT_MS;
  process.env.LLM_TIMEOUT_MS = "1000";
  t.after(() => {
    if (original === undefined) delete process.env.LLM_TIMEOUT_MS;
    else process.env.LLM_TIMEOUT_MS = original;
  });
  let calls = 0;
  const client = new OpenAI({
    apiKey: "local-test-only",
    fetch: async (_url, init) => {
      calls++;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      });
    },
  });
  const start = Date.now();
  assert.equal((await requestTriage("system", "invoice", client)).ok, false);
  assert.ok(Date.now() - start >= 900 && Date.now() - start < 3000);
  assert.equal(calls, 1);
});

const po: PurchaseOrder = {
  id: "po",
  poNumber: "PO-1",
  vendorName: "Vendor",
  approvedAmount: 100,
  costCentre: "Finance",
  status: "Open",
};
const invoice: Invoice = {
  id: "first",
  invoiceNumber: "INV-001",
  vendorName: "Vendor",
  amount: 100,
  taxAmount: null,
  invoiceDate: null,
  poNumber: "PO-1",
  poId: "po",
  status: "Pending",
  aiRecommendation: null,
  aiRationale: null,
  aiConfidence: null,
  aiFlags: null,
  humanOverride: null,
  overrideReason: null,
  createdAt: new Date(1000),
  updatedAt: new Date(1000),
  resolvedAt: null,
};
test("matching preserves the original invoice, flags subsequent duplicates and accepts partial invoices", () => {
  const duplicate = {
    ...invoice,
    id: "second",
    invoiceNumber: "INV-006",
    createdAt: new Date(2000),
  };
  assert.deepEqual(
    inspectInvoice({ ...invoice, po }, [invoice, duplicate], [po]).flags,
    [],
  );
  assert.deepEqual(
    inspectInvoice({ ...duplicate, po }, [invoice, duplicate], [po]).duplicates,
    ["INV-001"],
  );
  assert.deepEqual(
    inspectInvoice({ ...invoice, amount: 50, po }, [invoice], [po]).flags,
    [],
  );
  assert.ok(
    inspectInvoice(
      { ...invoice, po: null, poNumber: "PO-999" },
      [invoice],
      [po],
    ).flags.includes("PO does not exist"),
  );
  const missingPO = inspectInvoice(
    { ...invoice, po: null, poNumber: null },
    [invoice],
    [po],
  );
  assert.equal(missingPO.vendorKnown, true);
  assert.ok(!missingPO.flags.includes("Unrecognised vendor"));
  assert.ok(
    inspectInvoice(
      { ...invoice, po: { ...po, status: "Closed" } },
      [invoice],
      [po],
    ).flags.includes("PO is Closed"),
  );
});
