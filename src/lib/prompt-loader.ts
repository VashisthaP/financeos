import { readFile } from "node:fs/promises";
import path from "node:path";
export type PromptName = "invoice-triage-system" | "invoice-triage-user";
export function renderPrompt(
  template: string,
  variables: Readonly<Record<string, string | number>>,
) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key))
      throw new Error(`Missing prompt variable: ${key}`);
    return String(variables[key]);
  });
}
export async function loadPrompt(
  name: PromptName,
  variables: Readonly<Record<string, string | number>> = {},
) {
  if (!["invoice-triage-system", "invoice-triage-user"].includes(name))
    throw new Error("Unsupported prompt template");
  return renderPrompt(
    await readFile(path.join(process.cwd(), "prompts", `${name}.txt`), "utf8"),
    variables,
  );
}
