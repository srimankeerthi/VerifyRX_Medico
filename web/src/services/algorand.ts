import { getFunctionsUrl, supabase } from "@/lib/supabase";
import type {
  BlockchainHistoryEvent,
  BlockchainTransaction,
  BlockchainVerificationResult,
} from "@/types/api";

async function request<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const base = getFunctionsUrl();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (anon) headers.apikey = anon;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;
  }

  const response = await fetch(`${base}/${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const json = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(json.error || `Blockchain request failed (${response.status}).`);
  return json;
}

export type RegisterMedicineInput = {
  name: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  composition?: string;
  barcode?: string | null;
};

export function registerMedicine(input: RegisterMedicineInput): Promise<BlockchainTransaction & { medicineId: string; hash: string }> {
  return request("register-medicine", input);
}

export function transferOwnership(input: {
  medicineId: string;
  newOwner: string;
  role: "Distributor" | "Pharmacy" | "Customer";
}): Promise<BlockchainTransaction & { medicineId: string; previousOwner: string; newOwner: string; role: string }> {
  return request("transfer-ownership", input);
}

export function verifyMedicine(medicineId: string): Promise<BlockchainVerificationResult> {
  return request("verify-medicine", { medicineId });
}

export async function getTransaction(medicineId: string): Promise<{ transactionId: string | null; round: number }> {
  const result = await verifyMedicine(medicineId);
  return { transactionId: result.transactionId, round: result.round };
}

export async function getMedicineHistory(medicineId: string): Promise<BlockchainHistoryEvent[]> {
  const result = await verifyMedicine(medicineId);
  return result.history;
}