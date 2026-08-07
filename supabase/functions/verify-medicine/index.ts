import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { verifyMedicineProof } from "../_shared/algo.ts";
import { medicineHash } from "../_shared/hash.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "Server misconfigured." }, 500);

  try {
    const body = (await req.json()) as { medicineId?: string };
    const medicineId = body.medicineId?.trim() || "";
    if (!medicineId) return jsonResponse({ error: "medicineId is required." }, 400);

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: medicine, error } = await admin
      .from("medicines")
      .select("id,manufacturer,batch_number,expiry_date,blockchain_hash,blockchain_transaction_id,current_owner")
      .eq("id", medicineId)
      .maybeSingle();
    if (error || !medicine) return jsonResponse({ error: "Medicine not found." }, 404);

    const hash = await medicineHash(medicine.id, medicine.manufacturer || "", medicine.batch_number || "", medicine.expiry_date || "");
    const proof = medicine.blockchain_transaction_id
      ? await verifyMedicineProof({ transactionId: medicine.blockchain_transaction_id, medicineId: medicine.id, medicineHash: hash })
      : { verified: false, transactionId: "", round: 0, error: "No blockchain registration found." };
    const hashMatches = Boolean(medicine.blockchain_hash) && medicine.blockchain_hash === hash;
    const verified = hashMatches && proof.verified;

    const { data: history } = await admin
      .from("medicine_history")
      .select("event_type,previous_owner,new_owner,role,transaction_id,round,occurred_at")
      .eq("medicine_id", medicineId)
      .order("occurred_at", { ascending: true });

    return jsonResponse({
      verified,
      status: verified ? "Blockchain Verified" : "Possible Tampering Detected",
      medicineId,
      hash,
      currentOwner: medicine.current_owner,
      transactionId: medicine.blockchain_transaction_id,
      round: proof.round,
      verificationTime: new Date().toISOString(),
      history: history || [],
      error: proof.error,
    });
  } catch (error) {
    console.error(error);
    return jsonResponse({ error: "Blockchain verification failed." }, 500);
  }
});
