require("dotenv").config({
  path: require("path").resolve(__dirname, "../.env"),
});
// Load x402 env without clobbering Express PORT
require("dotenv").config({
  path: require("path").resolve(__dirname, "../x402/.env"),
  override: false,
});

const express = require("express");
const bodyParser = require("body-parser");
const twilio = require("twilio");
const { createClient } = require("@supabase/supabase-js");
const path = require("path");
const { pathToFileURL } = require("url");

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error("Missing VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env");
  process.exit(1);
}

const app = express();
app.use(bodyParser.urlencoded({ extended: false }));
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const supabase = createClient(supabaseUrl, serviceKey);

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "verifyrx-api",
    x402Resource: process.env.X402_RESOURCE_URL || "http://127.0.0.1:4021",
  });
});

/**
 * Premium medicine verification — server pays via x402 (Algorand TestNet USDC).
 * Flow: proxy → resource 402 → settle → retry → 200 JSON
 */
app.post("/api/x402/medicine-verify", async (req, res) => {
  try {
    const mod = await import(
      pathToFileURL(path.join(__dirname, "x402Pay.mjs")).href
    );
    const result = await mod.payAndVerifyMedicine(req.body || {});
    return res.json(result);
  } catch (err) {
    console.error("[x402 proxy]", err);
    const status = err.status || (err.code === "MISSING_PAYER" ? 503 : 502);
    return res.status(status).json({
      error: err.message || "x402 payment / verification failed",
      code: err.code || undefined,
      hint:
        err.code === "MISSING_PAYER"
          ? "Set AVM_MNEMONIC (or AVM_PRIVATE_KEY) in .env — funded Algorand TestNet payer opted into USDC"
          : "Ensure x402 resource server is running on X402_RESOURCE_URL and the payer wallet has TestNet ALGO + USDC",
      details: err.data || undefined,
    });
  }
});

app.post("/sms", async (req, res) => {
  try {
    const incomingMsg = String(req.body.Body || "").trim();
    const parts = incomingMsg.split(/\s+/);

    if (parts.length < 2) {
      return sendReply(res, "VerifyRX:\nInvalid format.\nUse: VERIFY <barcode>");
    }

    const barcode = parts[1];

    const { data: medicine, error } = await supabase
      .from("medicines")
      .select("*")
      .eq("barcode", barcode)
      .single();

    if (!medicine || error) {
      return sendReply(res, "VerifyRX:\nMedicine not found.");
    }

    const { count } = await supabase
      .from("scans")
      .select("*", { count: "exact", head: true })
      .eq("barcode", barcode);

    let status = "AUTHENTIC";
    let reason = "Verified manufacturer product.";

    if ((count || 0) > 3) {
      status = "SUSPICIOUS";
      reason = "Duplicate barcode detected multiple times.";
    }

    const name = medicine.brand_name || medicine.name || "Unknown";
    const expiry = medicine.expiry_date || "N/A";

    let message = `VerifyRX:\nMedicine: ${name}\nExpiry: ${expiry}\nStatus: ${status}\n\n${reason}`;

    if (status === "SUSPICIOUS") {
      message += "\nContact your pharmacist immediately.";
    }

    return sendReply(res, message);
  } catch (err) {
    console.error(err);
    return sendReply(res, "VerifyRX:\nServer error occurred.");
  }
});

function sendReply(res, message) {
  const twiml = new twilio.twiml.MessagingResponse();
  twiml.message(message);
  res.writeHead(200, { "Content-Type": "text/xml" });
  res.end(twiml.toString());
}

// Prefer API_PORT so loading x402/.env (PORT=4021) does not steal the API port
const PORT = Number(process.env.API_PORT || process.env.SMS_PORT || 5000);

app.listen(PORT, () => {
  console.log(`VerifyRX API (SMS + x402 proxy) on port ${PORT}`);
});
