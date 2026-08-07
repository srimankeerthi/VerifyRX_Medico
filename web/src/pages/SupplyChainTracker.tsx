import { useMemo, useState } from "react";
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

type Role = "Manufacturer" | "Distributor" | "Pharmacy" | "Consumer";
type PaymentState = "idle" | "loading" | "required" | "paying" | "complete" | "error";

type Stage = {
  name: string;
  location: string;
  date: string;
  time: string;
  scans: number;
  units: number;
  message: string;
  Icon: typeof Factory;
};

const roles: Role[] = ["Manufacturer", "Distributor", "Pharmacy", "Consumer"];

const stages: Stage[] = [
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

const scanHistory = [
  { event: "Consumer scan", place: "Bengaluru, IN", time: "Today, 04:22 PM", status: "Verified" },
  { event: "Pharmacy custody check", place: "Koramangala, IN", time: "Aug 07, 11:05 AM", status: "Verified" },
  { event: "Distributor custody check", place: "Bengaluru, IN", time: "Aug 04, 02:38 PM", status: "Verified" },
  { event: "Manufacturer registration", place: "Hyderabad, IN", time: "Aug 01, 09:14 AM", status: "Anchored" },
];

function formatPaymentBody(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return "Unable to display payment response.";
  }
}

export function SupplyChainTracker() {
  const [role, setRole] = useState<Role>("Distributor");
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const [paymentResponse, setPaymentResponse] = useState<unknown>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const selectedStage = useMemo(() => {
    const stageName = role === "Consumer" ? "End User" : role;
    return stages.find((stage) => stage.name === stageName) ?? stages[1];
  }, [role]);

  const roleMessage = {
    Manufacturer: "Register a new batch and anchor its fingerprint before dispatch.",
    Distributor: "Confirm custody at every handoff and keep the next destination visible.",
    Pharmacy: "Validate shelf stock before dispensing the pack to a patient.",
    Consumer: "Scan the pack to confirm authenticity and its full custody trail.",
  }[role];

  async function requestPremiumVerification() {
    setPaymentState("loading");
    setPaymentResponse(null);
    setPaymentError(null);
    try {
      const response = await fetch("http://localhost:4021/medicine-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicineId: "PCM240801", batchNumber: "PCM240801" }),
      });
      const rawBody = await response.text();
      let body: unknown = rawBody;
      try {
        body = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        // Keep non-JSON x402 responses readable in the payment card.
      }
      setPaymentResponse(body);
      if (response.status === 402) {
        setPaymentState("required");
        return;
      }
      if (!response.ok) throw new Error(`x402 server returned HTTP ${response.status}.`);
      setPaymentState("complete");
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Unable to reach the x402 server.");
      setPaymentState("error");
    }
  }

  function simulatePayment() {
    setPaymentState("paying");
    window.setTimeout(() => {
      setPaymentResponse({
        verified: true,
        trustScore: 98,
        transactionId: "ALG-PCM240801-8F41C9D2",
        network: "Algorand TestNet",
        blockchainVerified: true,
      });
      setPaymentState("complete");
    }, 850);
  }

  return (
    <main className="min-h-screen bg-[#08131d] px-4 py-8 text-slate-100 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col gap-5 border-b border-slate-700/70 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Algorand TestNet live
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">Blockchain Supply Chain Tracker</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400 sm:text-base">Track every step from Manufacturer to Patient with Algorand verification</p>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> Live trail · last sync 12 sec ago</div>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-700 bg-[#0d1d2a] p-2 shadow-2xl shadow-black/20">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {roles.map((item) => (
              <button key={item} type="button" onClick={() => setRole(item)} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition ${role === item ? "bg-emerald-400 text-[#07131c] shadow-lg shadow-emerald-400/20" : "text-slate-400 hover:bg-slate-800 hover:text-white"}`}>
                {item === "Manufacturer" && <Factory className="h-4 w-4" />}
                {item === "Distributor" && <Truck className="h-4 w-4" />}
                {item === "Pharmacy" && <Store className="h-4 w-4" />}
                {item === "Consumer" && <UserRound className="h-4 w-4" />}
                {item}
              </button>
            ))}
          </div>
          <p className="px-3 pb-1 pt-3 text-xs text-slate-500">{role} view: <span className="text-slate-300">{roleMessage}</span></p>
        </section>

        <section className="mb-6 grid gap-4 rounded-2xl border border-slate-700 bg-[#102331] p-5 shadow-2xl shadow-black/20 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex items-start gap-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300"><Pill className="h-6 w-6" /></div><div><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Tracked medicine</p><h2 className="mt-1 text-xl font-bold text-white">Paracetamol 650mg</h2><div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400"><span>Batch <strong className="font-mono text-slate-200">PCM240801</strong></span><span>Manufacturer <strong className="text-slate-200">ABC Pharma</strong></span><span>Expiry <strong className="text-slate-200">Aug 2026</strong></span></div></div></div>
          <div className="rounded-xl border border-slate-700 bg-[#0a1823] px-4 py-3 md:min-w-[210px]"><p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Selected checkpoint</p><p className="mt-1 flex items-center gap-2 font-bold text-emerald-300"><MapPin className="h-4 w-4" /> {selectedStage.location}</p></div>
        </section>

        <section className="mb-6">
          <div className="mb-4 flex items-end justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Immutable trail</p><h2 className="mt-1 text-xl font-bold text-white">Custody timeline</h2></div><span className="hidden text-xs text-slate-500 sm:block">Each checkpoint is signed and time-stamped</span></div>
          <div className="grid gap-3 lg:grid-cols-4">
            {stages.map((stage, index) => {
              const active = stage.name === selectedStage.name;
              return <div key={stage.name} className="flex items-stretch gap-3 lg:block">
                <div className={`relative flex-1 rounded-2xl border p-4 transition ${active ? "border-emerald-400/70 bg-[#123242] shadow-lg shadow-emerald-950/30" : "border-slate-700 bg-[#0d1d2a]"}`}>
                  <div className="flex items-center justify-between"><div className={`flex h-10 w-10 items-center justify-center rounded-xl ${active ? "bg-emerald-400 text-[#07131c]" : "bg-slate-800 text-slate-400"}`}><stage.Icon className="h-5 w-5" /></div>{active && <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[10px] font-bold uppercase text-emerald-300">Selected</span>}</div>
                  <h3 className="mt-4 font-bold text-white">{stage.name}</h3><p className="mt-1 flex items-center gap-1 text-xs text-slate-400"><MapPin className="h-3 w-3" /> {stage.location}</p>
                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-700/80 pt-3 text-xs"><div><p className="text-slate-500">Date</p><p className="mt-1 text-slate-200">{stage.date}</p></div><div><p className="text-slate-500">Time</p><p className="mt-1 text-slate-200">{stage.time}</p></div><div><p className="text-slate-500">Scans</p><p className="mt-1 font-bold text-slate-200">{stage.scans}</p></div><div><p className="text-slate-500">Remaining</p><p className="mt-1 font-bold text-emerald-300">{stage.units}</p></div></div>
                  <p className="mt-4 flex items-start gap-1.5 text-xs font-semibold leading-relaxed text-emerald-300"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {stage.message}</p>
                </div>
                {index < stages.length - 1 && <div className="flex items-center justify-center text-emerald-400 lg:hidden"><ArrowDown className="h-5 w-5" /></div>}
                {index < stages.length - 1 && <div className="hidden items-center justify-center py-3 text-emerald-400 lg:flex"><ChevronRight className="absolute ml-[calc(25%-1.25rem)] h-5 w-5" /></div>}
              </div>;
            })}
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">
          <section className="rounded-2xl border border-amber-400/30 bg-[#1b2020] p-5 shadow-xl shadow-black/20"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Inventory pulse</p><h2 className="mt-1 text-4xl font-black text-white">{selectedStage.units.toLocaleString()}</h2><p className="text-sm text-slate-400">units remaining at {selectedStage.name.toLowerCase()}</p></div><PackageCheck className="h-7 w-7 text-amber-300" /></div><div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-700"><div className="h-full w-[62%] rounded-full bg-gradient-to-r from-amber-400 to-emerald-400" /></div><p className="mt-4 flex gap-2 text-sm font-semibold text-amber-200"><AlertTriangle className="h-5 w-5 shrink-0" />{selectedStage.units < 650 ? "Stock is running low. Schedule the next replenishment." : role === "Distributor" ? "Distributor action: dispatch confirmed stock to the pharmacy." : "Inventory is healthy for this checkpoint."}</p></section>

          <section className="rounded-2xl border border-cyan-400/30 bg-[#0d202d] p-5 shadow-xl shadow-black/20"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-cyan-300">Premium verification</p><h2 className="mt-1 text-xl font-bold text-white">Deep-check this medicine</h2><p className="mt-1 text-sm text-slate-400">x402 payment unlocks a signed Algorand proof.</p></div><WalletCards className="h-7 w-7 text-cyan-300" /></div>
            {paymentState === "idle" && <button type="button" onClick={() => void requestPremiumVerification()} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3 text-sm font-black text-[#06141e] transition hover:bg-cyan-300"><ShieldCheck className="h-4 w-4" /> Premium Verify with x402 (Algorand)</button>}
            {paymentState === "loading" && <div className="mt-5 flex items-center gap-3 rounded-xl border border-slate-700 bg-[#08131d] p-4 text-sm text-slate-300"><Loader2 className="h-5 w-5 animate-spin text-cyan-300" /> Contacting the x402 verification server…</div>}
            {paymentState === "error" && <div className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200"><div className="flex items-center gap-2 font-bold"><XCircle className="h-5 w-5" /> Could not reach x402</div><p className="mt-2 text-xs text-rose-200/80">{paymentError}</p><button type="button" onClick={() => void requestPremiumVerification()} className="mt-3 rounded-lg border border-rose-300/40 px-3 py-2 text-xs font-bold">Retry request</button></div>}
            {(paymentState === "required" || paymentState === "paying") && <div className="mt-5 space-y-3"><div className="rounded-xl border border-amber-300/30 bg-amber-300/10 p-4"><div className="flex items-center gap-2 text-sm font-bold text-amber-200"><WalletCards className="h-4 w-4" /> HTTP 402 · Payment Required</div><pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-amber-100/70">{formatPaymentBody(paymentResponse)}</pre></div><button type="button" disabled={paymentState === "paying"} onClick={simulatePayment} className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 py-3 text-sm font-black text-[#20190a] disabled:opacity-70">{paymentState === "paying" ? <><Loader2 className="h-4 w-4 animate-spin" /> Confirming payment…</> : <>Pay $0.02 USDC on Algorand <ChevronRight className="h-4 w-4" /></>}</button></div>}
            {paymentState === "complete" && <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4"><div className="flex items-center gap-2 text-sm font-bold text-emerald-300"><CheckCircle2 className="h-5 w-5" /> Premium verification successful</div><div className="mt-4 grid gap-3 text-xs sm:grid-cols-2"><div><p className="text-slate-500">Trust Score</p><p className="mt-1 text-2xl font-black text-white">98<span className="text-sm text-emerald-300">/100</span></p></div><div><p className="text-slate-500">Network</p><p className="mt-1 font-bold text-slate-100">Algorand TestNet</p></div><div className="sm:col-span-2"><p className="text-slate-500">Transaction ID</p><p className="mt-1 break-all font-mono text-emerald-200">ALG-PCM240801-8F41C9D2</p></div></div><p className="mt-4 flex items-center gap-2 text-xs font-bold text-emerald-300"><CheckCircle2 className="h-4 w-4" /> blockchainVerified: true</p></div>}
          </section>
        </div>

        <section className="mt-6 rounded-2xl border border-slate-700 bg-[#0d1d2a] p-5"><div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Audit feed</p><h2 className="mt-1 text-xl font-bold text-white">Scan history</h2></div><Clock3 className="h-5 w-5 text-slate-500" /></div><div className="mt-4 divide-y divide-slate-700/70">{scanHistory.map((entry) => <div key={`${entry.event}-${entry.time}`} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-3"><div className="h-2 w-2 rounded-full bg-emerald-400" /><div><p className="text-sm font-bold text-slate-200">{entry.event}</p><p className="mt-1 text-xs text-slate-500">{entry.place}</p></div></div><div className="flex items-center gap-4 pl-5 text-xs sm:pl-0"><span className="text-slate-500">{entry.time}</span><span className="rounded-full bg-emerald-400/10 px-2.5 py-1 font-bold text-emerald-300">{entry.status}</span></div></div>)}</div></section>
      </div>
    </main>
  );
}
