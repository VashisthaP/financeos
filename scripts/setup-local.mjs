import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parse } from "dotenv";

let text;
try {
  text = await readFile(".env", "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  text = "";
}
const values = parse(text);
const defaults = {
  DATABASE_URL: "file:./dev.db",
  NEXTAUTH_URL: "http://127.0.0.1:3000",
  NEXTAUTH_SECRET: randomBytes(32).toString("hex"),
  OPENAI_API_KEY: "",
  OPENAI_BASE_URL: "https://integrate.api.nvidia.com/v1",
  OPENAI_MODEL: "nvidia/nemotron-3.5-bolt-e4b",
  LLM_TIMEOUT_MS: "10000",
};
for (const [key, value] of Object.entries(defaults)) {
  if (!values[key]) {
    text = text.replace(new RegExp(`^${key}=.*\\r?\\n?`, "gm"), "");
    text += `\n${key}="${value}"\n`;
  }
}
await writeFile(".env", text.trim() + "\n", { mode: 0o600 });
console.log(
  "Local environment ready. Existing keys preserved; secrets not printed.",
);
