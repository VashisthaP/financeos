import { parentPort, workerData } from "node:worker_threads";
import { getDocumentProxy, renderPageAsImage } from "unpdf";

// Prepares page images for the vision model. Input: { kind: "pdf" | "image", bytes }.
const MAX_SIDE = 2000;
const canvasImport = () => import("@napi-rs/canvas");

async function fromImage(bytes) {
  const { createCanvas, loadImage } = await canvasImport();
  const image = await loadImage(Buffer.from(bytes));
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = createCanvas(
    Math.round(image.width * scale),
    Math.round(image.height * scale),
  );
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return [canvas.toBuffer("image/jpeg", 85).toString("base64")];
}

async function fromPdf(bytes) {
  const probe = await getDocumentProxy(bytes.slice(), {
    isEvalSupported: false,
  });
  const total = probe.numPages;
  await probe.destroy();
  const images = [];
  for (const page of new Set([1, total])) {
    // Raw bytes let unpdf attach its canvas factory, which embedded images need.
    const png = await renderPageAsImage(bytes.slice(), page, {
      canvasImport,
      scale: 2,
    });
    images.push(Buffer.from(png).toString("base64"));
  }
  return images;
}

try {
  const bytes = new Uint8Array(workerData.bytes);
  const images =
    workerData.kind === "image" ? await fromImage(bytes) : await fromPdf(bytes);
  parentPort.postMessage({ ok: true, images });
} catch (error) {
  parentPort.postMessage({ ok: false, error: String(error?.stack ?? error) });
}
