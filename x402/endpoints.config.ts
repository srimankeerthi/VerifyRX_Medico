/**
 * VerifyRX x402 payment-protected endpoints (Algorand TestNet).
 */

import { USDC_TESTNET_ASA_ID } from "@x402/avm";
import { declareDiscoveryExtension } from "@x402-avm/extensions";

/** Full CAIP-2 TestNet id expected by GoPlausible facilitator (package constant is truncated). */
export const ALGORAND_TESTNET_CAIP2_FULL =
  "algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=";

export interface EndpointConfig {
  [key: string]: {
    accepts: Array<{
      scheme: "exact";
      price: string;
      network: string;
      payTo: string;
      extra: { asset: number };
    }>;
    description: string;
    extensions?: Record<string, unknown>;
  };
}

export function createPaymentConfig(avmAddress: string): EndpointConfig {
  return {
    "POST /medicine-verify": {
      accepts: [
        {
          scheme: "exact",
          price: "$0.02",
          network: ALGORAND_TESTNET_CAIP2_FULL,
          payTo: avmAddress,
          extra: {
            asset: Number(USDC_TESTNET_ASA_ID),
          },
        },
      ],
      description:
        "VerifyRX Premium Medicine Verification using Algorand Blockchain (x402)",
      extensions: declareDiscoveryExtension({
        bodyType: "json",
        input: {
          name: "Paracetamol 650mg",
          batchNumber: "PCM240801",
          manufacturer: "ABC Pharma",
          qr_text: '{"medicine":"Paracetamol","batch":"B1"}',
        },
        inputSchema: {
          properties: {
            name: { type: "string" },
            batchNumber: { type: "string" },
            manufacturer: { type: "string" },
            qr_text: { type: "string" },
            expiry: { type: "string" },
          },
          required: ["name"],
        },
        output: {
          example: {
            success: true,
            blockchainVerified: true,
            trustScore: 98,
            paidVia: "x402 / USDC Algorand TestNet",
            network: "Algorand TestNet",
          },
        },
      }),
    },
  };
}

export default createPaymentConfig;
