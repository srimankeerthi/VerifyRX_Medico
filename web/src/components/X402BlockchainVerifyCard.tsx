import { invokePremiumBlockchainVerify, type PremiumVerifyResponse } from "@/lib/x402";
import type { ScanResponse } from "@/types/api";
import { Loader2, ShieldCheck, Link2 } from "lucide-react";
import { useState } from "react";

type Props = {
  result: ScanResponse;
  scannedQrRaw?: string | null;
  medicineName?: string;
  manufacturer?: string;
  batchNo?: string;
  expiryDate?: string;
};

export function X402BlockchainVerifyCard({
  result,
  scannedQrRaw,
  medicineName,
  manufacturer,
  batchNo,
  expiryDate,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [premium, setPremium] = useState<PremiumVerifyResponse | null>(null);

  const onVerify = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await invokePremiumBlockchainVerify({
        name:
          medicineName ||
          result.medicine_name ||
          result.canonical_fields?.medicine_name ||
          "Unknown",
        batchNumber:
          batchNo ||
          result.canonical_fields?.batch_number ||
          result.key_values?.batch ||
          undefined,
        manufacturer:
          manufacturer ||
          result.canonical_fields?.manufacturer ||
          result.key_values?.manufacturer ||
          undefined,
        expiry:
          expiryDate ||
          result.canonical_fields?.expiry_date ||
          result.key_values?.expiry ||
          undefined,
        qr_text: scannedQrRaw || undefined,
      });
      setPremium(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "x402 verification failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/80 p-5 shadow-lg dark:border-emerald-900/40 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            x402 · Algorand TestNet
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Premium Blockchain Verify
          </h2>
          <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-slate-300">
            Pay-per-use medicine attestation via HTTP 402. Settles{" "}
            <span className="font-semibold">$0.02 USDC</span> on Algorand, then
            unlocks the verification response.
          </p>
        </div>
        <button
          type="button"
          onClick={onVerify}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Settling payment…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4" />
              Verify · $0.02 USDC
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </p>
      )}

      {premium && (
        <div className="mt-4 space-y-3 rounded-2xl border border-emerald-200/70 bg-white/80 p-4 dark:border-emerald-900/40 dark:bg-slate-950/50">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
              <Link2 className="h-3.5 w-3.5" />
              {premium.paidVia || "x402 / USDC Algorand TestNet"}
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              Trust score:{" "}
              <strong>{premium.trustScore ?? "—"}</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              Status:{" "}
              <strong>{premium.authenticity_status || "—"}</strong>
            </span>
          </div>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Medicine</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {premium.medicine?.name || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Batch</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {premium.medicine?.batchNumber || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Network</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {premium.blockchain?.network || "Algorand TestNet"}
                {premium.blockchain?.lastRound
                  ? ` · round ${premium.blockchain.lastRound}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Payer</dt>
              <dd className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                {premium.payerAddress || "—"}
              </dd>
            </div>
          </dl>
          {premium.settlement != null && (
            <pre className="max-h-40 overflow-auto rounded-xl bg-slate-900/90 p-3 text-[11px] text-emerald-100">
              {JSON.stringify(premium.settlement, null, 2)}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
