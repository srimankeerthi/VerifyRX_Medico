import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { registerMedicineOnChain } from "../_shared/algo.ts";
import { medicineHash } from "../_shared/hash.ts";

type RegisterBody = {
  name: string;
  manufacturer: string;
  batchNumber: string;
  expiryDate: string;
  composition?: string;
  barcode?: string | null;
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

    const body = (await req.json()) as Partial<RegisterBody>;
    const name = text(body.name);
    const manufacturer = text(body.manufacturer);
    const batchNumber = text(body.batchNumber);
    const expiryDate = text(body.expiryDate);
    if (!name || !manufacturer || !batchNumber || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
      return jsonResponse({ error: "name, manufacturer, batchNumber, and expiryDate (YYYY-MM-DD) are required." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: medicine, error: insertError } = await admin
      .from("medicines")
      .insert({
        name: name.slice(0, 500),
        manufacturer: manufacturer.slice(0, 500),
        batch_number: batchNumber.slice(0, 200),
        expiry_date: expiryDate,
        current_owner: manufacturer.slice(0, 500),
        composition: text(body.composition).slice(0, 2000),
        barcode: text(body.barcode) || null,
        authenticity_status: "verified",
      })
      .select("id")
      .single();
    if (insertError || !medicine?.id) return jsonResponse({ error: insertError?.message || "Failed to save medicine." }, 500);

    const hash = await medicineHash(medicine.id, manufacturer, batchNumber, expiryDate);
    try {
      const transaction = await registerMedicineOnChain({
        medicineId: medicine.id,
        medicineHash: hash,
        manufacturer,
        batchNumber,
        expiryDate,
      });
      const { error: updateError } = await admin
        .from("medicines")
        .update({ blockchain_hash: hash, blockchain_transaction_id: transaction.transactionId, blockchain_round: transaction.round, blockchain_timestamp: transaction.timestamp })
        .eq("id", medicine.id);
      if (updateError) throw updateError;

      await admin.from("medicine_history").insert({
        medicine_id: medicine.id,
        event_type: "registration",
        medicine_hash: hash,
        new_owner: manufacturer,
        role: "Manufacturer",
        transaction_id: transaction.transactionId,
        round: transaction.round,
        occurred_at: transaction.timestamp,
      });
      return jsonResponse({ medicineId: medicine.id, hash, ...transaction });
    } catch (error) {
      console.error("Algorand registration failed", error);
      return jsonResponse({ medicineId: medicine.id, error: error instanceof Error ? error.message : "Blockchain registration failed." }, 502);
    }
  } catch (error) {
    console.error(error);
    return jsonResponse({ error: "Registration failed." }, 500);
  }
});
