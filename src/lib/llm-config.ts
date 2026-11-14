export function getLLMConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const model = env.OPENAI_MODEL?.trim() || "nvidia/nemotron-3.5-bolt-e4b";
  const endpoint = (
    env.OPENAI_BASE_URL?.trim() || "https://integrate.api.nvidia.com/v1"
  ).replace(/\/+$/, "");
  const url = new URL(endpoint);
  const official = [
    "https://integrate.api.nvidia.com/v1",
    "https://api.openai.com/v1",
  ].includes(endpoint);
  const localMock =
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname === "/v1";
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (!official && !localMock)
  ) {
    throw new Error(
      "Unsupported LLM endpoint. Use the official NVIDIA/OpenAI API or a local test server.",
    );
  }
  return { model, endpoint };
}

export function requireLiveEndpoint(endpoint: string) {
  if (
    ![
      "https://integrate.api.nvidia.com/v1",
      "https://api.openai.com/v1",
    ].includes(endpoint)
  ) {
    throw new Error(
      "Live verification requires an official NVIDIA or OpenAI endpoint, not a mock server.",
    );
  }
}

export function getLLMTimeoutMs(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const timeout = Number(env.LLM_TIMEOUT_MS?.trim() || "10000");
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 120000) {
    throw new Error(
      "LLM_TIMEOUT_MS must be an integer between 1000 and 120000.",
    );
  }
  return timeout;
}
