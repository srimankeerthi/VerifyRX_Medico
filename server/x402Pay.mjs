/**
 * Server-side x402 payer for VerifyRX premium medicine verification.
 * Signs Algorand TestNet USDC payments and retries the resource server request.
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

/**
 * @param {Record<string, unknown>} body
 */
export async function payAndVerifyMedicine(body) {
  const resourceBase = (
    process.env.X402_RESOURCE_URL || "http://127.0.0.1:4021"
  ).replace(/\/$/, "");
  const url = `${resourceBase}/medicine-verify`;

  let privateKey = resolveSignerKey();
  if (!privateKey) {
    const mnemonic = process.env.AVM_MNEMONIC?.trim();
    if (!mnemonic) {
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

  const settlement = new x402HTTPClient(client).getPaymentSettleResponse((name) =>
    response.headers.get(name)
  );

  let data;
  const text = await response.text();
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    const err = new Error(
      data?.error || `x402 medicine-verify failed (${response.status})`
    );
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return {
    ...data,
    settlement: settlement || null,
    payerAddress: avmSigner.address,
  };
}
