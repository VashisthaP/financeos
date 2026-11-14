import http from "node:http";
const server = http.createServer(async (req, res) => {
  if (req.url === "/health") {
    res.end("ready");
    return;
  }
  let input = "";
  for await (const chunk of req) input += chunk;
  const request = JSON.parse(input);
  if (
    request.model !== "nvidia/nemotron-3.5-bolt-e4b" ||
    request.response_format?.type !== "json_object"
  ) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: { message: "Unexpected model or response format in test" },
      }),
    );
    return;
  }
  const user = request.messages.find((m) => m.role === "user").content;
  const invoiceLine = user
    .split("\n")
    .find((line) => line.startsWith("Invoice number: "));
  const invoiceNumber = JSON.parse(
    invoiceLine.slice("Invoice number: ".length),
  );
  if (invoiceNumber.startsWith("TEST-SLOW")) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  if (invoiceNumber.startsWith("TEST-FAIL")) {
    res.writeHead(429, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Mock rate limit" } }));
    return;
  }
  const result = {
    recommendation: "escalate",
    rationale:
      "The invoice requires a human check against the approved purchase order.",
    confidence: 0.91,
    flags: ["Mock evaluation evidence"],
  };
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      id: "local-mock",
      object: "chat.completion",
      model: request.model,
      choices: [
        {
          index: 0,
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify(result) },
        },
      ],
    }),
  );
});
server.listen(3101, "127.0.0.1");
