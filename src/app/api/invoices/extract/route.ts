import { NextResponse } from "next/server";
import { api, ApiError, authenticated } from "@/lib/api";
import { boundedFormData, inspectDocument } from "@/lib/pdf";
import { previewChecks } from "@/lib/invoices";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return api(async () => {
    await authenticated(request);
    const form = await boundedFormData(request);
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Select a PDF or image file.");
    const preview = await inspectDocument(file);
    return NextResponse.json({
      fileName: preview.fileName,
      fields: preview.fields,
      pages: preview.pages,
      engine: preview.engine,
      validation: await previewChecks(preview.fields),
      message: preview.message,
    });
  });
}
