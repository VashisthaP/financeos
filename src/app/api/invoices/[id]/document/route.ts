import { api, ApiError, authenticated } from "@/lib/api";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  return api(async () => {
    await authenticated(request);
    const doc = await prisma.invoiceDocument.findUnique({
      where: { invoiceId: params.id },
    });
    if (!doc) throw new ApiError(404, "This invoice has no attached document.");
    return new Response(new Uint8Array(doc.data), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `attachment; filename="${doc.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
