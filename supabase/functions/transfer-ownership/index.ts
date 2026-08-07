import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { recordCustomer, recordDistributor, recordPharmacy } from "../_shared/algo.ts";

type TransferBody = {
  medicineId: string;
  newOwner: string;
  role: "Distributor" | "Pharmacy" | "Customer";
};

const transitions: Record<string, string> = {
  Manufacturer: "Distributor",
  Distributor: "Pharmacy",
  Pharmacy: "Customer",
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !serviceKey || !anonKey) return jsonResponse({ error: "Server misconfigured." }, 500);

  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const auth = createClient(supabaseUrl, anonKey);
    const { data: userData } = token ? await auth.auth.getUser(token) : { data: { user: null } };
    if (!userData.user) return jsonResponse({ error: "Authentication required." }, 401);

    const body = (await req.json()) as Partial<TransferBody>;
    const medicineId = text(body.medicineId);
    const newOwner = text(body.newOwner);
    const role = body.role;
    if (!medicineId || !newOwner || !role || !["Distributor", "Pharmacy", "Customer"].includes(role)) {
      return jsonResponse({ error: "medicineId, newOwner, and a valid role are required." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: medicine, error: medicineError } = await admin
      .from("medicines")
      .select("id,current_owner")
      .eq("id", medicineId)
      .maybeSingle();
    if (medicineError || !medicine) return jsonResponse({ error: "Medicine not found." }, 404);

    const previousOwner = text(medicine.current_owner);
    if (transitions[previousOwner] !== role) {
      return jsonResponse({ error: `Invalid ownership transition from ${previousOwner || "unknown"} to ${role}.` }, 409);
    }

    const input = { medicineId, previousOwner, newOwner, role } as const;
    const transaction = role === "Distributor"
      ? await recordDistributor(input)
      : role === "Pharmacy"
      ? await recordPharmacy(input)
      : await recordCustomer(input);

    const { error: updateError } = await admin
      .from("medicines")
      .update({ current_owner: newOwner })
      .eq("id", medicineId)
      .eq("current_owner", previousOwner);
    if (updateError) throw updateError;

    const { error: historyError } = await admin.from("medicine_history").insert({
      medicine_id: medicineId,
      event_type: "transfer",
      previous_owner: previousOwner,
      new_owner: newOwner,
      role,
      transaction_id: transaction.transactionId,
      round: transaction.round,
      occurred_at: transaction.timestamp,
    });
    if (historyError) throw historyError;

    return jsonResponse({ medicineId, previousOwner, newOwner, role, ...transaction });
  } catch (error) {
    console.error(error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Ownership transfer failed." }, 500);
  }
});
