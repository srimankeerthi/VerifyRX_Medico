# VerifyRX — Setup & Deploy

## Architecture

| Piece | Path | Role |
|--------|------|------|
| Web app | `web/` | React + Vite UI (scan, compare, chat, auth, supply chain, x402 premium verify) |
| Supabase DB | `supabase/migrations/` | Postgres schema + RLS |
| Edge Functions | `supabase/functions/` | `qr-intel`, `medicine`, `scan`, `compare`, `chat`, `risk-analysis`, `sms-bridge` |
| API server | `server/` | Twilio `POST /sms` + x402 payer proxy `POST /api/x402/medicine-verify` |
| x402 resource server | `x402/` | Algorand TestNet HTTP 402 endpoint `POST /medicine-verify` ($0.02 USDC) |

The live scan flow uses **client verification + `qr-intel`**. Compare hits OpenFDA from the browser. Chat uses Groq (edge + browser fallback). **Premium Blockchain Verify** uses **x402 on Algorand TestNet**. **Supply Chain Tracker** (`/supply-chain`) shows Manufacturer → Distributor → Pharmacy → Consumer (live `medicines` by `medicine_id`, or demo data).

---

## 1. Clone & configure

```bash
git clone https://github.com/srimankeerthi/VerifyRX_Medico.git verifyrx
cd verifyrx
cp .env.example .env
# Fill Supabase URL/anon key, service role, Groq, Twilio as needed
cp .env web/.env
```

Project already linked in this workspace: `vrzhvzblddbdtmxtcjyu`.

---

## 2. Run locally

```bash
chmod +x scripts/dev.sh scripts/deploy.sh
./scripts/dev.sh
```

- Web: http://localhost:5173  
- API: http://localhost:5000/health (SMS + x402 proxy)  
- x402 resource: http://localhost:4021/health  

Or manually:

```bash
npm install && npm --prefix web install && npm --prefix x402 install
npm --prefix x402 run start          # :4021
node server/index.js                 # :5000
cd web && npm run dev                # :5173
```

### x402 Algorand setup (mandatory for premium verify)

1. Create two TestNet accounts (payer + receiver). Fund ALGO via [Lora faucet](https://lora.algokit.io/testnet/fund).
2. Opt both into TestNet USDC; fund USDC from [Circle faucet](https://faucet.circle.com/) (Algorand Testnet).
3. Set in `.env` / `x402/.env`:
   - `AVM_ADDRESS` = receiver public address (resource server)
   - `FACILITATOR_URL=https://facilitator.goplausible.xyz`
   - `AVM_MNEMONIC` = **payer** 25-word mnemonic (kept on Express proxy only)
   - `X402_RESOURCE_URL=http://127.0.0.1:4021`
   - `VITE_X402_PROXY_URL=http://localhost:5000/api/x402/medicine-verify`

Smoke tests:

```bash
# Unpaid → 402
curl -i -X POST http://localhost:4021/medicine-verify \
  -H 'Content-Type: application/json' -d '{"name":"Paracetamol"}'

# Paid via proxy → 200
curl -sS -X POST http://localhost:5000/api/x402/medicine-verify \
  -H 'Content-Type: application/json' \
  -d '{"name":"Paracetamol","batchNumber":"B1","manufacturer":"Cipla"}'
```

### Auth note
Enable **Email** auth in Supabase Dashboard → Authentication → Providers.  
Set Site URL to `http://localhost:5173` and add redirect `http://localhost:5173/auth/callback`.

---

## 3. Deploy everything

### A. Edge Functions + secrets

```bash
export SUPABASE_ACCESS_TOKEN=sbp_...   # Dashboard → Account → Access Tokens
export SUPABASE_PROJECT_REF=vrzhvzblddbdtmxtcjyu
./scripts/deploy.sh functions
```

This deploys: `scan`, `medicine`, `compare`, `chat`, `qr-intel`, `risk-analysis`, `sms-bridge` and pushes secrets from `.env`.

### B. Frontend (Vercel)

```bash
DEPLOY_VERCEL=1 ./scripts/deploy.sh web
```

Or in Vercel UI:

- Root directory: `web`
- Build: `npm run build`
- Output: `dist`
- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GROQ_API_KEY`, `VITE_X402_PROXY_URL`

### C. SMS webhook

```bash
./scripts/deploy.sh sms
```

Host `server/index.js` on Render/Railway/Fly, then set Twilio Messaging webhook to `https://YOUR_HOST/sms`.

### D. Full script

```bash
./scripts/deploy.sh all
```

---

## 4. Fresh Supabase project checklist

1. Create project → copy URL + anon + service role into `.env`
2. `./scripts/deploy.sh db` **or** run each file in `supabase/migrations/` in the SQL editor
3. `./scripts/deploy.sh functions`
4. Deploy web with Vite env vars
5. Auth: Email provider + redirect URLs for your production domain

---

## 5. Smoke tests

```bash
# DB
curl -H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" \
  "$VITE_SUPABASE_URL/rest/v1/medicines?select=id&limit=1"

# QR intel
curl -X POST "$VITE_SUPABASE_URL/functions/v1/qr-intel" \
  -H "apikey: $VITE_SUPABASE_ANON_KEY" \
  -H "Authorization: Bearer $VITE_SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"qr_text":"{\"medicine\":\"Paracetamol\",\"manufacturer\":\"Cipla\",\"batch\":\"B1\",\"expiry\":\"2027-12-31\"}"}'
```

---

## Security

`.env` files in the upstream repo contained live keys. Rotate Supabase service role, Groq, and Twilio credentials if this repo was public, and keep secrets out of git (see `.gitignore`).
