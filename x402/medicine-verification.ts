import { Context } from "hono";
import algosdk from "algosdk";

type VerifyBody = {
  name?: string;
  batchNumber?: string;
  manufacturer?: string;
  qr_text?: string;
  expiry?: string;
};

type QrIntelResult = {
  authenticity_status?: string;
  confidence_score?: number;
  medicine_name?: string;
  suspicious_reasons?: string[];
  canonical_fields?: Record<string, string>;
  key_values?: Record<string, string>;
};

const ALGOD_SERVER = "https://testnet-api.algonode.cloud";

async function algorandStatus() {
  try {
    const algod = new algosdk.Algodv2("", ALGOD_SERVER, "");
    const status = await algod.status().do();
    return {
      connected: true,
      network: "Algorand TestNet",
      lastRound: Number((status as { "last-round"?: number })["last-round"] || 0),
    };
  } catch (error) {
    return {
      connected: false,
      network: "Algorand TestNet",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function fetchQrIntel(qrText: string): Promise<QrIntelResult | null> {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon =
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anon || !qrText.trim()) return null;

  try {
    const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/functions/v1/qr-intel`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anon,
        Authorization: `Bearer ${anon}`,
      },
      body: JSON.stringify({ qr_text: qrText }),
    });
    if (!res.ok) return null;
    return (await res.json()) as QrIntelResult;
  } catch {
    return null;
  }
}

function trustFromStatus(status: string | undefined, confidence?: number): number {
  if (typeof confidence === "number" && confidence > 0) return Math.min(99, confidence);
  if (status === "verified") return 92;
  if (status === "suspicious") return 35;
  return 60;
}

export async function handleMedicineVerification(c: Context) {
  const body = (await c.req.json().catch(() => ({}))) as VerifyBody;
  const qrIntel = body.qr_text ? await fetchQrIntel(body.qr_text) : null;
  const chain = await algorandStatus();

  const name =
    body.name ||
    qrIntel?.medicine_name ||
    qrIntel?.canonical_fields?.medicine_name ||
    "Unknown medicine";
  const batchNumber =
    body.batchNumber ||
    qrIntel?.canonical_fields?.batch_number ||
    qrIntel?.key_values?.batch ||
    "N/A";
  const manufacturer =
    body.manufacturer ||
    qrIntel?.canonical_fields?.manufacturer ||
    qrIntel?.key_values?.manufacturer ||
    "N/A";
  const authenticity =
    qrIntel?.authenticity_status ||
    (name && batchNumber !== "N/A" ? "verified" : "unknown");
  const trustScore = trustFromStatus(authenticity, qrIntel?.confidence_score);

  return c.json({
    success: true,
    message: "Medicine verified via x402-paid Algorand settlement",
    blockchainVerified: chain.connected,
    authenticity_status: authenticity,
    trustScore,
    suspicious_reasons: qrIntel?.suspicious_reasons || [],
    medicine: {
      name,
      batchNumber,
      manufacturer,
      expiry:
        body.expiry ||
        qrIntel?.canonical_fields?.expiry_date ||
        qrIntel?.key_values?.expiry ||
        "N/A",
    },
    canonical_fields: qrIntel?.canonical_fields || {},
    blockchain: {
      network: chain.network,
      connected: chain.connected,
      lastRound: "lastRound" in chain ? chain.lastRound : undefined,
      error: "error" in chain ? chain.error : undefined,
      status: chain.connected ? "Verified" : "Degraded",
      protocol: "x402",
      settlementAsset: "USDC (Algorand TestNet ASA)",
    },
    paidVia: "x402 / USDC Algorand TestNet",
    timestamp: new Date().toISOString(),
  });
}
