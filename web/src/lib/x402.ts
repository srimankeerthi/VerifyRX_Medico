export type PremiumVerifyRequest = {
  name?: string;
  batchNumber?: string;
  manufacturer?: string;
  qr_text?: string | null;
  expiry?: string;
};

export type PremiumVerifyResponse = {
  success?: boolean;
  message?: string;
  blockchainVerified?: boolean;
  authenticity_status?: string;
  trustScore?: number;
  suspicious_reasons?: string[];
  medicine?: {
    name?: string;
    batchNumber?: string;
    manufacturer?: string;
    expiry?: string;
  };
  blockchain?: {
    network?: string;
    connected?: boolean;
    lastRound?: number;
    status?: string;
    protocol?: string;
    settlementAsset?: string;
    error?: string;
  };
  paidVia?: string;
  settlement?: unknown;
  payerAddress?: string;
  timestamp?: string;
  error?: string;
  hint?: string;
  /** True when X402_DEMO_MODE settled without on-chain USDC. */
  demoMode?: boolean;
};

function proxyUrl(): string {
  const fromEnv = import.meta.env.VITE_X402_PROXY_URL as string | undefined;
  if (fromEnv?.trim()) return fromEnv.replace(/\/$/, "");
  return "http://localhost:5000/api/x402/medicine-verify";
}

/** Calls Express x402 payer proxy → Algorand TestNet USDC settlement → medicine-verify. */
export async function invokePremiumBlockchainVerify(
  body: PremiumVerifyRequest
): Promise<PremiumVerifyResponse> {
  const res = await fetch(proxyUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const json = (await res.json()) as PremiumVerifyResponse;
  if (!res.ok) {
    throw new Error(json.error || json.hint || `Premium verify failed (${res.status})`);
  }
  return json;
}
