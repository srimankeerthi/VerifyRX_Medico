# VerifyRX Medico

Medicine authenticity verification: scan QR/barcodes, compare drugs, chat assistant, SMS, and **x402 pay-per-use Algorand verification**.

## Quick start

```bash
cp .env.example .env   # fill Supabase + Groq/Twilio + x402 payer mnemonic
cp .env web/.env
chmod +x scripts/*.sh
npm run dev            # web :5173 · API :5000 · x402 :4021
```

## x402 (Algorand) — required payment flow

1. Free QR scan via Supabase `qr-intel`
2. **Premium Blockchain Verify** button → Express proxy settles **$0.02 USDC** on Algorand TestNet via HTTP 402
3. Resource server `POST /medicine-verify` returns attestation after payment

Unpaid probe:

```bash
curl -i -X POST http://localhost:4021/medicine-verify \
  -H 'Content-Type: application/json' \
  -d '{"name":"Paracetamol"}'
# → HTTP 402 Payment Required
```

## Deploy

```bash
export SUPABASE_ACCESS_TOKEN=sbp_...
export SUPABASE_PROJECT_REF=your-project-ref
npm run deploy
DEPLOY_VERCEL=1 npm run deploy:web
```

Full guide: [DEPLOY.md](./DEPLOY.md)

## Stack

- **Frontend:** React 18 + Vite + TypeScript + Tailwind (`web/`)
- **Backend:** Supabase Postgres + Edge Functions
- **API:** Express SMS + x402 payment proxy (`server/`)
- **x402:** Hono resource server on Algorand TestNet (`x402/`)
- **Supply chain:** `/supply-chain` tracker (live `medicines` rows by `medicine_id`, or demo pack) + post-scan timeline panel

### Supply Chain

- Nav: **Supply Chain** → `/supply-chain`
- Live data: `/supply-chain?medicineId=<id>` reads Manufacturer / Distributor / Pharmacy from `public.medicines`
- After a barcode scan, use **Open Supply Chain Tracker** on the results page
- Premium verify on that page uses the x402 proxy (`VITE_X402_PROXY_URL`)
