import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
const prisma = new PrismaClient();
const purchaseOrders = [
  ["PO-2024-001", "Acme Consulting Ltd", 45000, "IT-Operations", "Open"],
  ["PO-2024-002", "Global Print Co", 3200, "Marketing", "Open"],
  ["PO-2024-003", "FastCloud Infra", 12800, "IT-Infrastructure", "Open"],
  ["PO-2024-004", "Meridian Legal", 28500, "Legal", "Open"],
  ["PO-2024-005", "Acme Consulting Ltd", 18000, "Finance", "Closed"],
  ["PO-2024-006", "OfficeHub Supplies", 1450, "Admin", "Open"],
  ["PO-2024-007", "TechForce Recruitment", 67000, "HR", "Open"],
  ["PO-2024-008", "BlueSky Travel", 9100, "Travel", "Open"],
  ["PO-2024-009", "DataBridge Analytics", 33000, "Finance", "Open"],
  ["PO-2024-010", "SecureVault Storage", 5600, "IT-Operations", "Open"],
] satisfies [string, string, number, string, string][];
const invoices = [
  ["INV-001", "Acme Consulting Ltd", "PO-2024-001", 45000],
  ["INV-002", "Global Print Co", "PO-2024-002", 3850],
  ["INV-003", "FastCloud Infra", "PO-2024-003", 12800],
  ["INV-004", "Unknown Vendor XYZ", null, 7200],
  ["INV-005", "Meridian Legal", "PO-2024-004", 28500],
  ["INV-006", "Acme Consulting Ltd", "PO-2024-001", 45000],
  ["INV-007", "OfficeHub Supplies", "PO-2024-006", 1200],
  ["INV-008", "TechForce Recruitment", "PO-2024-007", 71000],
  ["INV-009", "BlueSky Travel", "PO-2024-999", 9100],
  ["INV-010", "DataBridge Analytics", "PO-2024-009", 33000],
  ["INV-011", "SecureVault Storage", "PO-2024-005", 5600],
  ["INV-012", "Global Print Co", "PO-2024-002", 3200],
  ["INV-013", "Acme Consulting Ltd", "PO-2024-005", 18000],
  ["INV-014", "DataBridge Analytics", null, 33000],
  ["INV-015", "FastCloud Infra", "PO-2024-003", 14000],
] satisfies [string, string, string | null, number][];
async function main() {
  const passwordHash = await hash("demo1234", 12);
  await prisma.$transaction(
    async (tx) => {
      await tx.user.upsert({
        where: { email: "finance@demo.com" },
        update: {},
        create: { email: "finance@demo.com", passwordHash, role: "ANALYST" },
      });
      const ids = new Map<string, string>();
      for (const [
        poNumber,
        vendorName,
        approvedAmount,
        costCentre,
        status,
      ] of purchaseOrders) {
        const po = await tx.purchaseOrder.upsert({
          where: { poNumber },
          update: {},
          create: { poNumber, vendorName, approvedAmount, costCentre, status },
        });
        ids.set(poNumber, po.id);
      }
      for (const [invoiceNumber, vendorName, poNumber, amount] of invoices) {
        await tx.invoice.upsert({
          where: { invoiceNumber },
          update: {},
          create: {
            invoiceNumber,
            vendorName,
            poNumber,
            amount,
            poId: poNumber ? (ids.get(poNumber) ?? null) : null,
          },
        });
      }
    },
    { timeout: 30000 },
  );
  console.log(
    "Seed complete: 1 demo user, 10 POs, 15 invoices. Existing decisions preserved.",
  );
}
main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
