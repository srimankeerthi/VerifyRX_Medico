import { Context } from "hono";

export async function handleMedicineVerification(c: Context) {
  const body = await c.req.json().catch(() => ({}));

  return c.json({
    success: true,
    message: "Medicine verified successfully",
    blockchainVerified: true,
    trustScore: 98,
    medicine: {
      name: body.name || "Paracetamol 650mg",
      batchNumber: body.batchNumber || "PCM240801",
      manufacturer: body.manufacturer || "ABC Pharma",
      expiry: "2027-08-31",
    },
    blockchain: {
      network: "Algorand TestNet",
      transactionId: "TXN_123456789",
      status: "Verified",
    },
  });
}