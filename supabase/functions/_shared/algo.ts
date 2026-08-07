import algosdk from "npm:algosdk@3";

const ALGOD_SERVER = "https://testnet-api.algonode.cloud";
const NETWORK_NAME = "Algorand TestNet";

export type BlockchainVerification = {
  connected: boolean;
  network: string;
  lastRound?: number;
  error?: string;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Check Algorand TestNet availability without allowing network errors to fail a scan. */
export async function verifyMedicineOnChain(): Promise<BlockchainVerification> {
  try {
    const algod = new algosdk.Algodv2("", ALGOD_SERVER, "");
    const status = await algod.status().do();

    return {
      connected: true,
      network: NETWORK_NAME,
 lastRound: status["last-round"] as number,
    };
  } catch (error) {
    return {
      connected: false,
      network: NETWORK_NAME,
      error: errorMessage(error),
    };
  }
}

export async function recordVerification(..._args: unknown[]): Promise<void> {
  // TODO: Record a medicine verification transaction on Algorand.
}

export async function recordManufacturer(..._args: unknown[]): Promise<void> {
  // TODO: Record a manufacturer event on Algorand.
}

export async function recordDistributor(..._args: unknown[]): Promise<void> {
  // TODO: Record a distributor event on Algorand.
}

export async function recordPharmacy(..._args: unknown[]): Promise<void> {
  // TODO: Record a pharmacy event on Algorand.
}