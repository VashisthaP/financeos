import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy } from "unpdf";

let pdf;
try {
  pdf = await getDocumentProxy(new Uint8Array(workerData), {
    isEvalSupported: false,
  });
  if (pdf.numPages > 20) throw new Error("PAGE_LIMIT");
  let text = "";
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      if (text.length > 50000) throw new Error("TEXT_LIMIT");
    }
    text += "\n";
    page.cleanup();
  }
  parentPort.postMessage({ ok: true, text, pages: pdf.numPages });
} catch (error) {
  parentPort.postMessage({
    ok: false,
    code:
      error?.name === "PasswordException"
        ? "PASSWORD"
        : error?.message === "PAGE_LIMIT"
          ? "PAGE_LIMIT"
          : error?.message === "TEXT_LIMIT"
            ? "TEXT_LIMIT"
            : "INVALID_PDF",
  });
} finally {
  if (pdf) await pdf.destroy();
}
