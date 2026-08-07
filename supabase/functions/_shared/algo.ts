import algosdk from "npm:algosdk@3";

const DEFAULT_ALGOD_SERVER = "https://testnet-api.algonode.cloud";
const NETWORK_NAME = "Algorand TestNet";
const MAX_NOTE_BYTES = 900;

export type BlockchainVerification = {
  connected: boolean;
  network: string;
  lastRound?: number;
  error?: string;
};

export type BlockchainTransaction = {
  transactionId: string;
  round: number;
  timestamp: string;
};

export type MedicineRegistration = {
  medicineId: string;
  medicineHash: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
};

export type OwnershipTransfer = {
  medicineId: string;
  previousOwner: string;
  newOwner: string;
  role: "Distributor" | "Pharmacy" | "Customer";
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Missing ${name} environment variable.`);
  return value;
}

function algodClient(): algosdk.Algodv2 {
  const server = Deno.env.get("ALGORAND_ALGOD_SERVER")?.trim() || DEFAULT_ALGOD_SERVER;
  const token = Deno.env.get("ALGORAND_ALGOD_TOKEN")?.trim() || "";
  const port = Deno.env.get("ALGORAND_ALGOD_PORT")?.trim() || "";
  return new algosdk.Algodv2(token, server, port);
}

function signer(): algosdk.Account {
  const mnemonic = requiredEnv("ALGORAND_MNEMONIC");
  return algosdk.mnemonicToSecretKey(mnemonic);
}

function encodeNote(value: Record<string, string>): Uint8Array {
  const note = new TextEncoder().encode(JSON.stringify(value));
  if (note.byteLength > MAX_NOTE_BYTES) {
    throw new Error("Blockchain note exceeds the permitted size.");
  }
  return note;
}

function transactionTimestamp(block: unknown, fallback = new Date()): string {
  const record = block as { block?: { ts?: number } };
  const seconds = record.block?.ts;
  return typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : fallback.toISOString();
}

async function submitNote(note: Record<string, string>): Promise<BlockchainTransaction> {
  const algod = algodClient();
  const account = signer();
  const params = await algod.getTransactionParams().do();
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: account.addr,
    receiver: account.addr,
    amount: 0,
    note: encodeNote(note),
    suggestedParams: params,
  });
  const signed = txn.signTxn(account.sk);
  const { txId } = await algod.sendRawTransaction(signed).do();
  const pending = await algosdk.waitForConfirmation(algod, txId, 4);
  const round = Number(pending["confirmed-round"]);
  if (!Number.isSafeInteger(round) || round <= 0) {
    throw new Error("Algorand transaction was not confirmed.");
  }
  const block = await algod.block(round).do();
  return {
    transactionId: txId,
    round,
    timestamp: transactionTimestamp(block),
  };
}

/** Check TestNet availability without allowing a network error to fail a scan. */
export async function verifyMedicineOnChain(): Promise<BlockchainVerification> {
  try {
    const status = await algodClient().status().do();
    return {
      connected: true,
      network: NETWORK_NAME,
      lastRound: Number(status["last-round"]),
    };
  } catch (error) {
    return { connected: false, network: NETWORK_NAME, error: errorMessage(error) };
  }
}

export async function registerMedicineOnChain(input: MedicineRegistration): Promise<BlockchainTransaction> {
  // Registration notes intentionally contain no medicine metadata beyond the hash.
  return submitNote({ type: "medicine_registration", medicineHash: input.medicineHash });
}

export async function recordVerification(input: { medicineId: string; medicineHash: string }): Promise<BlockchainTransaction> {
  return submitNote({ type: "medicine_verification", medicineId: input.medicineId, medicineHash: input.medicineHash });
}

export async function recordManufacturer(input: MedicineRegistration): Promise<BlockchainTransaction> {
  return registerMedicineOnChain(input);
}

export async function recordDistributor(input: OwnershipTransfer): Promise<BlockchainTransaction> {
  return submitNote({ type: "ownership_transfer", medicineId: input.medicineId, previousOwner: input.previousOwner, newOwner: input.newOwner, role: input.role });
}

export async function recordPharmacy(input: OwnershipTransfer): Promise<BlockchainTransaction> {
  return submitNote({ type: "ownership_transfer", medicineId: input.medicineId, previousOwner: input.previousOwner, newOwner: input.newOwner, role: input.role });
}

export async function recordCustomer(input: OwnershipTransfer): Promise<BlockchainTransaction> {
  return submitNote({ type: "ownership_transfer", medicineId: input.medicineId, previousOwner: input.previousOwner, newOwner: input.newOwner, role: input.role });
}

export async function getTransaction(transactionId: string): Promise<{ round: number; note: Record<string, string> | null }> {
  const txId = transactionId.trim();
  if (!txId) throw new Error("Transaction ID is required.");
  const transaction = await algodClient().pendingTransactionInformation(txId).do();
  const encoded = transaction.txn?.txn?.note;
  if (!encoded) return { round: Number(transaction["confirmed-round"] || 0), note: null };
  const bytes = typeof encoded === "string" ? Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)) : encoded;
  return { round: Number(transaction["confirmed-round"] || 0), note: JSON.parse(new TextDecoder().decode(bytes)) as Record<string, string> };
}

export async function getMedicineHistory(transactionIds: string[]): Promise<Array<{ transactionId: string; round: number; note: Record<string, string> | null }>> {
  const history = [];
  for (const transactionId of transactionIds) {
    const transaction = await getTransaction(transactionId);
    history.push({ transactionId, ...transaction });
  }
  return history;
}

export async function verifyMedicineProof(input: {
  transactionId: string;
  medicineId: string;
  medicineHash: string;
}): Promise<{ verified: boolean; transactionId: string; round: number; error?: string }> {
  try {
    const transaction = await getTransaction(input.transactionId);
    const verified = transaction.note?.type === "medicine_registration" &&
      transaction.note.medicineHash === input.medicineHash;
    return { verified, transactionId: input.transactionId, round: transaction.round };
  } catch (error) {
    return { verified: false, transactionId: input.transactionId, round: 0, error: errorMessage(error) };
  }
}