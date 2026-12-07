import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy, renderPageAsImage } from "unpdf";

// Renders the first and last page to PNG so a vision model can read scans.
try {
  const bytes = new Uint8Array(workerData);
  const probe = await getDocumentProxy(bytes.slice(), {
    isEvalSupported: false,
  });
  const total = probe.numPages;
  await probe.destroy();
  const images = [];
  for (const page of new Set([1, total])) {
    // Raw bytes let unpdf attach its canvas factory, which embedded images need.
    const png = await renderPageAsImage(bytes.slice(), page, {
      canvasImport: () => import("@napi-rs/canvas"),
      scale: 2,
    });
    images.push(Buffer.from(png).toString("base64"));
  }
  parentPort.postMessage({ ok: true, images });
} catch (error) {
  parentPort.postMessage({ ok: false, error: String(error?.stack ?? error) });
}
