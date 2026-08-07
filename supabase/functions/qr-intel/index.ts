import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { verifyMedicineProof } from "../_shared/algo.ts";
import { medicineHash } from "../_shared/hash.ts";
import { runUniversalIntel } from "../_shared/universal_intel.ts";

type Body = {
  qr_text?: string | null;
  image?: string | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  try {
    const body = (await req.json()) as Body;
    const qrText = String(body.qr_text || "").trim();
    if (!qrText) return jsonResponse({ error: "Missing qr_text." }, 400);

    const result = await runUniversalIntel(qrText);
    let blockchainVerification: Record<string, unknown> | undefined;

    if (supabaseUrl && serviceKey) {
      const admin = createClient(supabaseUrl, serviceKey);
      await admin.from("qr_intelligence_logs").insert({
        qr_text: qrText,
        qr_type: result.qr_type,
        source_url: result.source_url,
        source_type: result.source_type,
        confidence_score: result.confidence_score,
        authenticity_status: result.authenticity_status,
        canonical_fields: result.canonical_fields,
        key_values: result.key_values,
        sections: result.sections,
        redirect_chain: result.redirect_chain,
        raw_source_data: result.raw_source_data,
      });

      const candidateId = String(
        result.canonical_fields.medicine_id || result.key_values.medicine_id || qrText
      ).trim();
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidateId)) {
        const { data: medicine } = await admin
          .from("medicines")
          .select("id,manufacturer,batch_number,expiry_date,blockchain_hash,blockchain_transaction_id,current_owner")
          .eq("id", candidateId)
          .maybeSingle();
        if (medicine) {
          const hash = await medicineHash(
            medicine.id,
            medicine.manufacturer || "",
            medicine.batch_number || "",
            medicine.expiry_date || ""
          );
          const proof = medicine.blockchain_transaction_id
            ? await verifyMedicineProof({
                transactionId: medicine.blockchain_transaction_id,
                medicineId: medicine.id,
                medicineHash: hash,
              })
            : { verified: false, transactionId: "", round: 0, error: "No blockchain registration found." };
          blockchainVerification = {
            verified: Boolean(medicine.blockchain_hash) && medicine.blockchain_hash === hash && proof.verified,
            status: Boolean(medicine.blockchain_hash) && medicine.blockchain_hash === hash && proof.verified
              ? "Blockchain Verified"
              : "Possible Tampering Detected",
            currentOwner: medicine.current_owner,
            transactionId: medicine.blockchain_transaction_id,
            round: proof.round,
            verificationTime: new Date().toISOString(),
            error: proof.error,
          };
        }
      }
    }

    return jsonResponse({
      id: crypto.randomUUID(),
      ...result,
      fetched_data: {
        sections: result.sections,
        redirect_chain: result.redirect_chain,
        raw_source_data: result.raw_source_data,
      },
      structured: result.structured,
      blockchain_verification: blockchainVerification,
      risk_level:
        result.authenticity_status === "suspicious"
          ? "high"
          : result.authenticity_status === "verified"
          ? "low"
          : "medium",
    });
  } catch (e) {
    console.error(e);
    return jsonResponse({ error: "Universal QR intelligence failed." }, 500);
  }
});
