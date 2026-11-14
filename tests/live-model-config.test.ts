import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "dotenv";
import { getLLMConfig, getLLMTimeoutMs } from "../src/lib/llm-config";

test("fresh demo setup selects the proven model within the original ten-second deadline", async () => {
  const example = parse(await readFile(".env.example", "utf8"));
  const defaults = getLLMConfig({});
  assert.equal(defaults.model, "nvidia/nemotron-3.5-bolt-e4b");
  assert.deepEqual(getLLMConfig(example), defaults);
  assert.equal(getLLMTimeoutMs(example), 10000);
  const setup = await readFile("scripts/setup-local.mjs", "utf8");
  assert.ok(setup.includes(`OPENAI_MODEL: "${defaults.model}"`));
  assert.ok(setup.includes('LLM_TIMEOUT_MS: "10000"'));
});
