import { useMedicineCatalog } from "@/hooks/useMedicineCatalog";
import { useMedicineSupplyChain } from "@/hooks/useMedicineSupplyChain";
import {
  formatClockFromParts,
  formatDisplayDate,
  nowLocalClock,
  todayLocalISO,
} from "@/lib/medicineSupplyChain";
import {
  invokePremiumBlockchainVerify,
  type PremiumVerifyResponse,
} from "@/lib/x402";
import type { MedicineScanRow } from "@/types/medicine";
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Factory,
  Loader2,
  MapPin,
  PackageCheck,
  Pill,
  ShieldCheck,
  Store,
  Truck,
  UserRound,
  WalletCards,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

type Role = "Manufacturer" | "Distributor" | "Pharmacy" | "Consumer";
type PaymentState = "idle" | "loading" | "complete" | "error";

type Stage = {
  name: string;
  location: string;
  date: string;
  time: string;
  scans: number | string;
  units: number | string;
  message: string;
  Icon: typeof Factory;
};

const roles: Role[] = ["Manufacturer", "Distributor", "Pharmacy", "Consumer"];

const DEMO_STAGES: Stage[] = [
  {
    name: "Manufacturer",
    location: "Hyderabad, IN",
    date: "Aug 01, 2024",
    time: "09:14 AM",
    scans: 12,
    units: 1000,
    message: "Batch registered and verified on Algorand",
    Icon: Factory,
  },
  {
    name: "Distributor",
    location: "Bengaluru, IN",
    date: "Aug 04, 2024",
    time: "02:38 PM",
    scans: 8,
    units: 847,
    message: "847 units remaining · custody verified",
    Icon: Truck,
  },
  {
    name: "Pharmacy",
    location: "Koramangala, IN",
    date: "Aug 07, 2024",
    time: "11:05 AM",
    scans: 4,
    units: 624,
    message: "624 units remaining · shelf stock verified",
    Icon: Store,
  },
  {
    name: "End User",
    location: "Bengaluru, IN",
    date: "Aug 08, 2024",
    time: "04:22 PM",
    scans: 1,
    units: 623,
    message: "Pack verified · 1 unit dispensed",
    Icon: UserRound,
  },
];

const DEMO_HISTORY = [
  { event: "Consumer scan", place: "Bengaluru, IN", time: "Today, 04:22 PM", status: "Verified" },
  { event: "Pharmacy custody check", place: "Koramangala, IN", time: "Aug 07, 11:05 AM", status: "Verified" },
  { event: "Distributor custody check", place: "Bengaluru, IN", time: "Aug 04, 02:38 PM", status: "Verified" },
  { event: "Manufacturer registration", place: "Hyderabad, IN", time: "Aug 01, 09:14 AM", status: "Anchored" },
];

function stageFromRow(
  name: string,
  row: MedicineScanRow | null | undefined,
  Icon: typeof Factory,
  fallbackMessage: string
): Stage {
  return {
    name,
    location: row?.location?.trim() || "—",
    date: formatDisplayDate(row?.scan_date),
    time: formatClockFromParts(row?.scan_date, row?.scan_time),
    scans: row?.scan_cnt ?? "—",
    units: "—",
    message: row ? fallbackMessage : "Awaiting custody event in ledger",
    Icon,
  };
}

export function SupplyChainTracker() {
  const [searchParams] = useSearchParams();
  const medicineIdParam = searchParams.get("medicineId")?.trim() || null;

  const [role, setRole] = useState<Role>("Distributor");
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const [paymentResult, setPaymentResult] = useState<PremiumVerifyResponse | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState("Locating…");

  const {
    rows,
    loading: chainLoading,
    error: chainError,
    manufacturer,
    distributor,
    pharmacy,
  } = useMedicineSupplyChain(medicineIdParam);

  const { row: catalog, loading: catalogLoading } = useMedicineCatalog(medicineIdParam);

  const liveMode = Boolean(medicineIdParam) && !chainLoading && rows.length > 0;

  useEffect(() => {
    if (!medicineIdParam) {
      setUserLocation("Bengaluru, IN");
      return;
    }
    if (!navigator.geolocation) {
      setUserLocation("Location unavailable");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation(
          `${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}`
        );
      },
      () => setUserLocation("Permission denied"),
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }, [medicineIdParam]);

  const stages: Stage[] = useMemo(() => {
    if (!liveMode) return DEMO_STAGES;
    return [
      stageFromRow(
        "Manufacturer",
        manufacturer,
        Factory,
        "Batch registered · manufacturer custody recorded"
      ),
      stageFromRow(
        "Distributor",
        distributor,
        Truck,
        "Custody verified at distribution handoff"
      ),
      stageFromRow(
        "Pharmacy",
        pharmacy,
        Store,
        "Shelf stock verified before dispense"
      ),
      {
        name: "End User",
        location: userLocation,
        date: formatDisplayDate(todayLocalISO()),
        time: nowLocalClock(),
        scans: "—",
        units: "—",
        message: "Live consumer checkpoint",
        Icon: UserRound,
      },
    ];
  }, [liveMode, manufacturer, distributor, pharmacy, userLocation]);

  const scanHistory = useMemo(() => {
    if (!liveMode) return DEMO_HISTORY;
    const order = [manufacturer, distributor, pharmacy].filter(Boolean) as MedicineScanRow[];
    return [
      {
        event: "Consumer scan",
        place: userLocation,
        time: `${formatDisplayDate(todayLocalISO())}, ${nowLocalClock()}`,
        status: "Live",
      },
      ...[...order].reverse().map((r) => ({
        event: `${r.role || "Checkpoint"} custody`,
        place: r.location || "—",
        time: `${formatDisplayDate(r.scan_date)}, ${formatClockFromParts(r.scan_date, r.scan_time)}`,
        status: (r.scan_cnt ?? 0) > 6 ? "Attention" : "Verified",
      })),
    ];
  }, [liveMode, manufacturer, distributor, pharmacy, userLocation]);

  const selectedStage = useMemo(() => {
    const stageName = role === "Consumer" ? "End User" : role;
    return stages.find((stage) => stage.name === stageName) ?? stages[1];
  }, [role, stages]);

  const roleMessage = {
    Manufacturer: "Register a new batch and anchor its fingerprint before dispatch.",
    Distributor: "Confirm custody at every handoff and keep the next destination visible.",
    Pharmacy: "Validate shelf stock before dispensing the pack to a patient.",
    Consumer: "Scan the pack to confirm authenticity and its full custody trail.",
  }[role];

  const medicineName =
    catalog?.medicine_name ||
    manufacturer?.batch_no ||
    (liveMode ? `Medicine ${medicineIdParam}` : "Paracetamol 650mg");
  const batchNo = catalog?.batch_no || "PCM240801";
  const expiry = catalog?.expiry_date
    ? formatDisplayDate(catalog.expiry_date)
    : "Aug 2026";

  async function requestPremiumVerification() {
    setPaymentState("loading");
    setPaymentResult(null);
    setPaymentError(null);
    try {
      const result = await invokePremiumBlockchainVerify({
        name: typeof medicineName === "string" ? medicineName : "Unknown",
        batchNumber: String(batchNo),
        manufacturer: "VerifyRX supply chain",
        expiry: String(expiry),
        qr_text: medicineIdParam
          ? JSON.stringify({
              medicine: medicineName,
              batch: batchNo,
              medicine_id: medicineIdParam,
            })
          : undefined,
      });
      setPaymentResult(result);
      setPaymentState("complete");
    } catch (error) {
      setPaymentError(
        error instanceof Error ? error.message : "Unable to complete x402 verification."
      );
      setPaymentState("error");
    }
  }

  return (
    <main className="min-h-screen bg-[#08131d] px-4 py-8 text-slate-100 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col gap-5 border-b border-slate-700/70 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Algorand TestNet · x402
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
              Blockchain Supply Chain Tracker
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400 sm:text-base">
              Track every step from Manufacturer to Patient with Algorand verification
            </p>
            {medicineIdParam ? (
              <p className="mt-2 font-mono text-xs text-emerald-200/80">
                medicine_id: {medicineIdParam}
                {liveMode ? " · live ledger" : chainLoading || catalogLoading ? " · loading…" : " · demo fallback"}
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Demo pack shown. Scan a barcode, then open this page with{" "}
                <code className="text-slate-300">?medicineId=…</code> for live data.
              </p>
            )}
            {chainError && (
              <p className="mt-2 text-xs text-amber-300">{chainError}</p>
            )}
          </div>
          <div className="flex flex-col items-start gap-2 text-xs font-semibold text-slate-400 lg:items-end">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Live trail
            </div>
            <Link
              to="/scan"
              className="rounded-lg border border-slate-600 px-3 py-1.5 text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200"
            >
              Scan another pack
            </Link>
          </div>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-700 bg-[#0d1d2a] p-2 shadow-2xl shadow-black/20">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {roles.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRole(item)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition ${
                  role === item
                    ? "bg-emerald-400 text-[#07131c] shadow-lg shadow-emerald-400/20"
                    : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {item === "Manufacturer" && <Factory className="h-4 w-4" />}
                {item === "Distributor" && <Truck className="h-4 w-4" />}
                {item === "Pharmacy" && <Store className="h-4 w-4" />}
                {item === "Consumer" && <UserRound className="h-4 w-4" />}
                {item}
              </button>
            ))}
          </div>
          <p className="px-3 pb-1 pt-3 text-xs text-slate-500">
            {role} view: <span className="text-slate-300">{roleMessage}</span>
          </p>
        </section>

        <section className="mb-6 grid gap-4 rounded-2xl border border-slate-700 bg-[#102331] p-5 shadow-2xl shadow-black/20 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
              <Pill className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                Tracked medicine
              </p>
              <h2 className="mt-1 text-xl font-bold text-white">{medicineName}</h2>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
                <span>
                  Batch <strong className="font-mono text-slate-200">{batchNo}</strong>
                </span>
                <span>
                  Expiry <strong className="text-slate-200">{expiry}</strong>
                </span>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-700 bg-[#0a1823] px-4 py-3 md:min-w-[210px]">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Selected checkpoint
            </p>
            <p className="mt-1 flex items-center gap-2 font-bold text-emerald-300">
              <MapPin className="h-4 w-4" /> {selectedStage.location}
            </p>
          </div>
        </section>

        <section className="mb-6">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
                Immutable trail
              </p>
              <h2 className="mt-1 text-xl font-bold text-white">Custody timeline</h2>
            </div>
            <span className="hidden text-xs text-slate-500 sm:block">
              Manufacturer → Distributor → Pharmacy → Consumer
            </span>
          </div>
          <div className="grid gap-3 lg:grid-cols-4">
            {stages.map((stage, index) => {
              const active = stage.name === selectedStage.name;
              return (
                <div key={stage.name} className="flex items-stretch gap-3 lg:block">
                  <div
                    className={`relative flex-1 rounded-2xl border p-4 transition ${
                      active
                        ? "border-emerald-400/70 bg-[#123242] shadow-lg shadow-emerald-950/30"
                        : "border-slate-700 bg-[#0d1d2a]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                          active
                            ? "bg-emerald-400 text-[#07131c]"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        <stage.Icon className="h-5 w-5" />
                      </div>
                      {active && (
                        <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[10px] font-bold uppercase text-emerald-300">
                          Selected
                        </span>
                      )}
                    </div>
                    <h3 className="mt-4 font-bold text-white">{stage.name}</h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                      <MapPin className="h-3 w-3" /> {stage.location}
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-700/80 pt-3 text-xs">
                      <div>
                        <p className="text-slate-500">Date</p>
                        <p className="mt-1 text-slate-200">{stage.date}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Time</p>
                        <p className="mt-1 text-slate-200">{stage.time}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Scans</p>
                        <p className="mt-1 font-bold text-slate-200">{stage.scans}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Remaining</p>
                        <p className="mt-1 font-bold text-emerald-300">{stage.units}</p>
                      </div>
                    </div>
                    <p className="mt-4 flex items-start gap-1.5 text-xs font-semibold text-slate-300">
                      <PackageCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      {stage.message}
                    </p>
                  </div>
                  {index < stages.length - 1 && (
                    <div className="hidden items-center text-slate-600 lg:flex lg:justify-center lg:py-2">
                      <ArrowDown className="h-4 w-4 rotate-[-90deg]" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-2xl border border-slate-700 bg-[#0d1d2a] p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                  Audit feed
                </p>
                <h2 className="mt-1 text-xl font-bold text-white">Scan history</h2>
              </div>
              <Clock3 className="h-5 w-5 text-slate-500" />
            </div>
            <div className="mt-4 divide-y divide-slate-700/70">
              {scanHistory.map((entry) => (
                <div
                  key={`${entry.event}-${entry.time}`}
                  className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-2 rounded-full bg-emerald-400" />
                    <div>
                      <p className="text-sm font-bold text-slate-200">{entry.event}</p>
                      <p className="mt-1 text-xs text-slate-500">{entry.place}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 pl-5 text-xs sm:pl-0">
                    <span className="text-slate-500">{entry.time}</span>
                    <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 font-bold text-emerald-300">
                      {entry.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-emerald-400/20 bg-[#102331] p-5 shadow-xl shadow-emerald-950/20">
            <div className="flex items-center gap-2 text-emerald-300">
              <WalletCards className="h-5 w-5" />
              <p className="text-xs font-bold uppercase tracking-widest">x402 premium</p>
            </div>
            <h2 className="mt-2 text-xl font-bold text-white">Algorand attestation</h2>
            <p className="mt-2 text-sm text-slate-400">
              Pay-per-use medicine verification via HTTP 402 · $0.02 USDC on Algorand TestNet
              (demo mode settles locally if the payer wallet is unfunded).
            </p>

            {paymentState === "idle" && (
              <button
                type="button"
                onClick={() => void requestPremiumVerification()}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-black text-[#07131c]"
              >
                Verify · $0.02 USDC <ChevronRight className="h-4 w-4" />
              </button>
            )}

            {paymentState === "loading" && (
              <div className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-slate-600 px-4 py-3 text-sm text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin" /> Settling x402 payment…
              </div>
            )}

            {paymentState === "error" && (
              <div className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200">
                <div className="flex items-center gap-2 font-bold">
                  <XCircle className="h-5 w-5" /> Verification failed
                </div>
                <p className="mt-2 text-xs text-rose-200/80">{paymentError}</p>
                <button
                  type="button"
                  onClick={() => void requestPremiumVerification()}
                  className="mt-3 rounded-lg border border-rose-300/40 px-3 py-2 text-xs font-bold"
                >
                  Retry
                </button>
              </div>
            )}

            {paymentState === "complete" && paymentResult && (
              <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" /> Premium verification successful
                </div>
                {paymentResult.demoMode && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" /> Demo settlement (no on-chain USDC)
                  </p>
                )}
                <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="text-slate-500">Trust Score</p>
                    <p className="mt-1 text-2xl font-black text-white">
                      {paymentResult.trustScore ?? "—"}
                      <span className="text-sm text-emerald-300">/100</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Network</p>
                    <p className="mt-1 font-bold text-slate-100">
                      {paymentResult.blockchain?.network || "Algorand TestNet"}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-slate-500">Paid via</p>
                    <p className="mt-1 break-all text-emerald-200">
                      {paymentResult.paidVia || "x402 / USDC Algorand TestNet"}
                    </p>
                  </div>
                </div>
                <p className="mt-4 flex items-center gap-2 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  blockchainVerified: {String(Boolean(paymentResult.blockchainVerified))}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
