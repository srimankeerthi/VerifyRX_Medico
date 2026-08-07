/**
 * Server-side x402 payer for VerifyRX premium medicine verification.
 * Signs Algorand TestNet USDC payments and retries the resource server request.
 * When X402_DEMO_MODE=1 (or payment fails with X402_DEMO_FALLBACK=1), uses
 * /medicine-verify-demo so UI can be tested without TestNet faucet funds.
 */
import { config as loadEnv } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { x402Client, wrapFetchWithPayment, x402HTTPClient } from "@x402/fetch";
import {
  toClientAvmSigner,
  ExactAvmScheme,
  ALGORAND_TESTNET_CAIP2,
} from "@x402/avm";
import {
  ed25519SigningKeyFromWrappedSecret,
} from "@algorandfoundation/algokit-utils/crypto";
import { seedFromMnemonic } from "@algorandfoundation/algokit-utils/algo25";

/** Full CAIP-2 TestNet id expected by GoPlausible facilitator. */
const ALGORAND_TESTNET_CAIP2_FULL =
  "algorand:SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.resolve(__dirname, "../.env") });
loadEnv({ path: path.resolve(__dirname, "../x402/.env") });

async function secretKeyFromMnemonic(avmMnemonic) {
  const seed = seedFromMnemonic(avmMnemonic);
  const seedCopy = new Uint8Array(seed);
  const wrappedSeed = {
    unwrapEd25519Seed: async () => seed,
    wrapEd25519Seed: async () => {},
  };
  const wrappedSecret = await ed25519SigningKeyFromWrappedSecret(wrappedSeed);
  return Buffer.concat([
    Buffer.from(seedCopy),
    Buffer.from(wrappedSecret.ed25519Pubkey),
  ]).toString("base64");
}

function resolveSignerKey() {
  if (process.env.AVM_PRIVATE_KEY?.trim()) {
    return process.env.AVM_PRIVATE_KEY.trim();
  }
  return null;
}

function demoEnabled() {
  const v = (process.env.X402_DEMO_MODE || "").toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function demoFallbackEnabled() {
  const v = (process.env.X402_DEMO_FALLBACK || "1").toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

async function verifyViaDemo(resourceBase, body) {
  const res = await fetch(`${resourceBase}/medicine-verify-demo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Demo verify failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return {
    ...data,
    demoMode: true,
    paidVia: "x402 demo (no on-chain USDC — faucet not funded)",
    settlement: {
      success: true,
      demo: true,
      network: "algorand:testnet",
      note: "Simulated settlement for local testing without TestNet funds",
    },
    payerAddress: process.env.AVM_PAYER_ADDRESS || "demo-payer",
  };
}

/**
 * @param {Record<string, unknown>} body
 */
export async function payAndVerifyMedicine(body) {
  const resourceBase = (
    process.env.X402_RESOURCE_URL || "http://127.0.0.1:4021"
  ).replace(/\/$/, "");

  if (demoEnabled()) {
    return verifyViaDemo(resourceBase, body);
  }

  const url = `${resourceBase}/medicine-verify`;

  let privateKey = resolveSignerKey();
  if (!privateKey) {
    const mnemonic = process.env.AVM_MNEMONIC?.trim();
    if (!mnemonic) {
      if (demoFallbackEnabled()) {
        return verifyViaDemo(resourceBase, body);
      }
      const err = new Error(
        "Missing AVM_MNEMONIC or AVM_PRIVATE_KEY for x402 payer wallet"
      );
      err.code = "MISSING_PAYER";
      throw err;
    }
    privateKey = await secretKeyFromMnemonic(mnemonic);
  }

  const avmSigner = toClientAvmSigner(privateKey);
  const client = new x402Client();
  client.register(ALGORAND_TESTNET_CAIP2_FULL, new ExactAvmScheme(avmSigner));
  client.register(ALGORAND_TESTNET_CAIP2, new ExactAvmScheme(avmSigner));
  const fetchWithPayment = wrapFetchWithPayment(fetch, client);

  const response = await fetchWithPayment(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });

  let settlement = null;
  try {
    settlement = new x402HTTPClient(client).getPaymentSettleResponse((name) =>
      response.headers.get(name)
    );
  } catch {
    settlement = null;
  }

  let data;
  const text = await response.text();
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    if (demoFallbackEnabled() && (response.status === 402 || !settlement)) {
      return verifyViaDemo(resourceBase, body);
    }
    const err = new Error(
      response.status === 402
        ? "Payment required but settlement failed — fund payer with TestNet ALGO + USDC (opt-in ASA 10458941)"
        : data?.error || `x402 medicine-verify failed (${response.status})`
    );
    err.status = response.status === 402 ? 502 : response.status;
    err.code = response.status === 402 ? "PAYMENT_FAILED" : undefined;
    err.data = data;
    err.payerAddress = avmSigner.address;
    throw err;
  }

  return {
    ...data,
    settlement: settlement || null,
    payerAddress: avmSigner.address,
  };
}
