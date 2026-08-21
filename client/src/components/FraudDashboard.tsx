import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { trpc } from "@/lib/trpc";
import type { IncidentRecord, Severity } from "@shared/fraud";
import {
  Activity,
  Bot,
  BrainCircuit,
  CircleAlert,
  Clock3,
  Gauge,
  Network,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const severityClasses: Record<Severity, string> = {
  LOW: "border-sky-400/25 bg-sky-400/10 text-sky-200",
  HIGH: "border-amber-400/25 bg-amber-400/10 text-amber-200",
  CRITICAL: "border-rose-400/25 bg-rose-400/10 text-rose-200",
};

const decisionClasses = {
  ALLOW: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
  MONITOR: "border-sky-400/20 bg-sky-400/10 text-sky-300",
  STEP_UP: "border-amber-400/20 bg-amber-400/10 text-amber-300",
  BLOCK: "border-rose-400/20 bg-rose-400/10 text-rose-300",
};

function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
  tone = "cyan",
}: {
  label: string;
  value: string | number;
  helper: string;
  icon: typeof Activity;
  tone?: "cyan" | "rose" | "amber" | "violet";
}) {
  const tones = {
    cyan: "text-cyan-300 from-cyan-400/20",
    rose: "text-rose-300 from-rose-400/20",
    amber: "text-amber-300 from-amber-400/20",
    violet: "text-violet-300 from-violet-400/20",
  };
  return (
    <section className="panel relative overflow-hidden p-4 sm:p-5">
      <div className={cn("absolute inset-x-0 top-0 h-20 bg-gradient-to-b to-transparent", tones[tone])} />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="eyebrow">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">{value}</p>
          <p className="mt-1 text-xs text-slate-400">{helper}</p>
        </div>
        <div className={cn("rounded-xl border border-white/10 bg-slate-950/40 p-2.5", tones[tone])}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </section>
  );
}

function VolumeChart({ data }: { data: Array<{ timestamp: number; current: number; baseline: number }> }) {
  const points = data.map(point => ({ ...point, time: new Date(point.timestamp).toLocaleTimeString([], { minute: "2-digit", second: "2-digit" }) }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={points} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id="volume" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.45} />
            <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#23304a" vertical={false} />
        <XAxis dataKey="time" tick={{ fill: "#72819b", fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
        <YAxis tick={{ fill: "#72819b", fontSize: 10 }} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={{ background: "#10182a", border: "1px solid #253451", borderRadius: 10 }} labelStyle={{ color: "#e2e8f0" }} />
        <Area type="monotone" dataKey="current" name="Current volume" stroke="#22d3ee" strokeWidth={2} fill="url(#volume)" />
        <Line type="monotone" dataKey="baseline" name="EWMA baseline" stroke="#8191ad" strokeWidth={1.5} strokeDasharray="4 5" dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function RiskChart({ data }: { data: Array<{ timestamp: number; risk: number }> }) {
  const points = data.map(point => ({ ...point, time: new Date(point.timestamp).toLocaleTimeString([], { minute: "2-digit", second: "2-digit" }) }));
  return (
    <ResponsiveContainer width="100%" height={190}>
      <LineChart data={points} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
        <CartesianGrid stroke="#23304a" vertical={false} />
        <XAxis dataKey="time" tick={{ fill: "#72819b", fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
        <YAxis domain={[0, 100]} tick={{ fill: "#72819b", fontSize: 10 }} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={{ background: "#10182a", border: "1px solid #253451", borderRadius: 10 }} labelStyle={{ color: "#e2e8f0" }} />
        <Line type="monotone" dataKey="risk" name="Hybrid risk" stroke="#c084fc" strokeWidth={2.25} dot={false} activeDot={{ r: 4, fill: "#f0abfc" }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function NetworkGraph({ nodes, edges }: { nodes: Array<{ id: string; label: string; type: string; risk: number }>; edges: Array<{ source: string; target: string; weight: number }> }) {
  const rendered = nodes.slice(0, 14).map((node, index) => ({ ...node, x: 10 + (index % 5) * 21, y: 15 + Math.floor(index / 5) * 34 + (index % 3) * 3 }));
  const lookup = new Map(rendered.map(node => [node.id, node]));
  return (
    <div className="graph-grid relative h-[245px] overflow-hidden rounded-xl border border-slate-800 bg-[#09101e]">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full opacity-55">
        {edges.slice(0, 20).map((edge, index) => {
          const from = lookup.get(edge.source);
          const to = lookup.get(edge.target);
          if (!from || !to) return null;
          return <line key={`${edge.source}-${edge.target}-${index}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={edge.weight > 6 ? "#fb7185" : "#22d3ee"} strokeWidth={0.4 + Math.min(edge.weight, 10) / 14} />;
        })}
      </svg>
      {rendered.map(node => (
        <div key={node.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${node.x}%`, top: `${node.y}%` }}>
          <div className={cn("grid h-8 w-8 place-items-center rounded-lg border text-[9px] font-bold shadow-lg", node.risk >= 50 ? "border-rose-400/50 bg-rose-400/20 text-rose-100" : "border-cyan-400/35 bg-cyan-400/10 text-cyan-100")}>
            {node.type.slice(0, 2).toUpperCase()}
          </div>
          <p className="mt-1 max-w-[58px] truncate text-center text-[8px] text-slate-400">{node.label}</p>
        </div>
      ))}
    </div>
  );
}

function IncidentDrawer({
  incident,
  onClose,
  onEnrich,
  loading,
}: {
  incident: IncidentRecord;
  onClose: () => void;
  onEnrich: () => void;
  loading: boolean;
}) {
  const activeRules = incident.risk.ruleTriggers.filter(rule => rule.triggered);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm">
      <aside className="h-full w-full max-w-xl overflow-y-auto border-l border-slate-700 bg-[#0a1120] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Incident dossier</p>
            <h2 className="mt-2 text-xl font-semibold text-white">{incident.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{incident.merchantId} · {new Date(incident.createdAt).toLocaleTimeString()}</p>
          </div>
          <Button variant="ghost" onClick={onClose} className="text-slate-300">Close</Button>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3"><p className="eyebrow">Risk</p><p className="mt-1 text-2xl font-semibold text-rose-300">{incident.risk.riskScore}</p></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3"><p className="eyebrow">ML probability</p><p className="mt-1 text-2xl font-semibold text-violet-300">{incident.risk.modelScores.fraudProbability.toFixed(0)}%</p></div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3"><p className="eyebrow">Anomaly</p><p className="mt-1 text-2xl font-semibold text-cyan-300">{incident.risk.modelScores.anomalyScore.toFixed(0)}</p></div>
        </div>
        <section className="mt-5 rounded-xl border border-cyan-400/15 bg-cyan-400/5 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex gap-2"><Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" /><div><p className="text-sm font-medium text-cyan-100">Evidence-bounded analyst explanation</p><p className="mt-1 text-sm leading-6 text-slate-300">{incident.explanation.analystExplanation}</p></div></div>
            <Button size="sm" variant="outline" onClick={onEnrich} disabled={loading} className="shrink-0 border-cyan-400/30 text-cyan-200">{loading ? "Generating" : "Enrich"}</Button>
          </div>
          <p className="mt-3 border-t border-cyan-200/10 pt-3 text-xs text-slate-400"><strong className="text-slate-300">Recommended:</strong> {incident.explanation.recommendedResponse}</p>
        </section>
        <section className="mt-5"><h3 className="section-title">Triggered controls</h3><div className="mt-3 space-y-2">{activeRules.map(rule => <div key={rule.ruleId} className="rounded-lg border border-slate-800 bg-slate-900/50 p-3"><div className="flex justify-between"><span className="font-mono text-xs text-cyan-200">{rule.ruleId}</span><span className="text-xs font-semibold text-rose-300">+{rule.score}</span></div><p className="mt-1 text-sm text-slate-400">{rule.reason}</p></div>)}</div></section>
        <section className="mt-5"><h3 className="section-title">Entity chain</h3><div className="mt-3 flex flex-wrap gap-2">{incident.relatedEntities.map(entity => <span key={`${entity.type}-${entity.id}`} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-300">{entity.type}: {entity.id}</span>)}</div></section>
        <section className="mt-5 rounded-xl border border-rose-400/20 bg-rose-400/5 p-4"><p className="eyebrow text-rose-300">Circuit breaker</p><p className="mt-2 text-lg font-semibold text-rose-100">{incident.circuitBreaker.state}</p><p className="mt-1 text-sm text-slate-400">{incident.circuitBreaker.reason}</p></section>
      </aside>
    </div>
  );
}

export default function FraudDashboard() {
  const utils = trpc.useUtils();
  const [selected, setSelected] = useState<IncidentRecord | null>(null);
  const snapshot = trpc.fraud.snapshot.useQuery(undefined, { refetchInterval: 2500 });
  const simulate = trpc.fraud.runScenario.useMutation({ onSuccess: result => { utils.fraud.snapshot.setData(undefined, result.snapshot); utils.fraud.snapshot.invalidate(); } });
  const reset = trpc.fraud.resetDemo.useMutation({ onSuccess: result => utils.fraud.snapshot.setData(undefined, result) });
  const enrich = trpc.fraud.enrichIncident.useMutation({ onSuccess: incident => { setSelected(incident); utils.fraud.snapshot.invalidate(); } });
  const data = snapshot.data;
  const feed = useMemo(() => data?.threatFeed.slice(0, 12) ?? [], [data]);

  if (!data) return <div className="grid min-h-screen place-items-center bg-[#070b14] text-slate-200"><div className="flex items-center gap-3"><RefreshCw className="h-5 w-5 animate-spin text-cyan-300" />Initialising Sentinel telemetry…</div></div>;

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100">
      <div className="pointer-events-none absolute inset-0 overflow-hidden"><div className="absolute left-[-12rem] top-[-14rem] h-[32rem] w-[32rem] rounded-full bg-cyan-400/10 blur-[130px]" /><div className="absolute right-[-14rem] top-[12rem] h-[32rem] w-[32rem] rounded-full bg-violet-500/10 blur-[140px]" /></div>
      <header className="relative border-b border-slate-800/80 bg-[#090e19]/85 px-4 py-3 backdrop-blur-xl sm:px-7"><div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-300/30 bg-cyan-400/10"><ShieldCheck className="h-5 w-5 text-cyan-200" /></div><div><div className="flex items-center gap-2"><h1 className="font-semibold tracking-tight text-white">VelocityGuard</h1><span className="hidden rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.15em] text-cyan-200 sm:block">SENTINEL</span></div><p className="text-[11px] text-slate-500">Real-time fraud defence command</p></div></div><div className="flex items-center gap-2"><div className="hidden items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1.5 text-xs text-emerald-300 sm:flex"><span className="pulse-dot" />Streaming protected</div><Button size="sm" variant="outline" onClick={() => reset.mutate()} disabled={reset.isPending} className="border-slate-700 bg-slate-900/40 text-slate-300 hover:bg-slate-800">Reset demo</Button></div></div></header>
      <main className="relative mx-auto max-w-[1600px] px-4 py-5 sm:px-7 sm:py-7">
        <div className="mb-6 flex flex-col justify-between gap-4 xl:flex-row xl:items-end"><div><p className="eyebrow text-cyan-300">Live command centre</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Ecosystem-level threat visibility</h2><p className="mt-2 max-w-2xl text-sm text-slate-400">Velocity, behavior, unsupervised anomaly and supervised fraud signals are fused before enforcement. Analyst explanations are constrained to the resulting evidence.</p></div><div className="flex flex-wrap gap-2"><Button onClick={() => simulate.mutate({ scenario: "normal", count: 18 })} disabled={simulate.isPending} className="bg-slate-800 text-slate-100 hover:bg-slate-700"><Activity className="mr-2 h-4 w-4" />Normal traffic</Button><Button onClick={() => simulate.mutate({ scenario: "card_testing", count: 32 })} disabled={simulate.isPending} className="border border-amber-400/30 bg-amber-400/10 text-amber-100 hover:bg-amber-400/20"><Bot className="mr-2 h-4 w-4" />Inject card test</Button><Button onClick={() => simulate.mutate({ scenario: "flash_sale", count: 140 })} disabled={simulate.isPending} className="bg-rose-500 text-white hover:bg-rose-400"><Zap className="mr-2 h-4 w-4" />Inject flash spike</Button></div></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><MetricCard label="Transactions" value={data.totals.transactions.toLocaleString()} helper="Events processed" icon={Activity} /><MetricCard label="Throughput" value={`${data.totals.tps} TPS`} helper="Latest 10 seconds" icon={Gauge} tone="violet" /><MetricCard label="Elevated risk" value={data.totals.fraudDetected.toLocaleString()} helper="MONITOR or above" icon={Radar} tone="amber" /><MetricCard label="Blocked" value={data.totals.blocked.toLocaleString()} helper="Circuit action applied" icon={ShieldAlert} tone="rose" /><MetricCard label="Active incidents" value={data.totals.activeIncidents} helper="Merchant breakpoints" icon={CircleAlert} tone="rose" /></div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[1.55fr_.85fr]"><section className="panel p-4 sm:p-5"><div className="mb-4 flex justify-between gap-3"><div><p className="section-title">Transaction velocity · live baseline</p><p className="mt-1 text-xs text-slate-500">EWMA baseline overlaid on observed event volume</p></div><span className="text-[10px] uppercase tracking-widest text-slate-500">Current · baseline</span></div><VolumeChart data={data.transactionSeries} /></section><section className="panel p-4 sm:p-5"><div className="flex justify-between"><div><p className="section-title">Hybrid risk trajectory</p><p className="mt-1 text-xs text-slate-500">Rules + anomaly + supervised score</p></div><BrainCircuit className="h-5 w-5 text-violet-300" /></div><div className="mt-3"><RiskChart data={data.riskSeries} /></div><div className="mt-2 grid grid-cols-3 gap-2 text-center"><div><p className="text-lg font-semibold text-violet-200">27%</p><p className="text-[10px] uppercase tracking-wider text-slate-500">Velocity</p></div><div><p className="text-lg font-semibold text-violet-200">47%</p><p className="text-[10px] uppercase tracking-wider text-slate-500">Models</p></div><div><p className="text-lg font-semibold text-violet-200">26%</p><p className="text-[10px] uppercase tracking-wider text-slate-500">Behavior</p></div></div></section></div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[.85fr_1.15fr_1fr]"><section className="panel overflow-hidden"><div className="flex items-center justify-between border-b border-slate-800 px-4 py-4"><div><p className="section-title">Active attack panel</p><p className="mt-1 text-xs text-slate-500">Detection-to-enforcement state</p></div><CircleAlert className="h-5 w-5 text-rose-300" /></div><ScrollArea className="h-[320px]"><div className="space-y-2 p-3">{data.incidents.length ? data.incidents.map(incident => <button key={incident.id} onClick={() => setSelected(incident)} className="w-full rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-left transition hover:border-rose-400/30"><div className="flex justify-between gap-2"><Badge className={cn("border text-[10px]", severityClasses[incident.severity])}>{incident.severity}</Badge><span className="font-mono text-xs text-rose-300">{incident.risk.riskScore}/100</span></div><p className="mt-2 text-sm font-medium text-slate-100">{incident.title}</p><p className="mt-1 truncate text-xs text-slate-500">{incident.merchantId} · {incident.suspiciousTransactions} suspicious events</p><div className="mt-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-rose-300"><span className="pulse-dot" /> {incident.circuitBreaker.state}</div></button>) : <p className="p-6 text-center text-sm text-slate-500">No active incidents. Inject a scenario to exercise the response path.</p>}</div></ScrollArea></section><section className="panel p-4 sm:p-5"><div className="flex justify-between"><div><p className="section-title">Coordinated activity graph</p><p className="mt-1 text-xs text-slate-500">User → IP → Device → Card → Merchant</p></div><Network className="h-5 w-5 text-cyan-300" /></div><div className="mt-4"><NetworkGraph nodes={data.graph.nodes} edges={data.graph.edges} /></div><p className="mt-3 text-xs text-slate-500">Coral nodes exceed the coordination-risk threshold. Edge weight records observed relationship volume.</p></section><section className="panel overflow-hidden"><div className="flex items-center justify-between border-b border-slate-800 px-4 py-4"><div><p className="section-title">Circuit breaker telemetry</p><p className="mt-1 text-xs text-slate-500">Auto-recovery is cooldown-bound</p></div><Clock3 className="h-5 w-5 text-amber-300" /></div><div className="space-y-2 p-3">{data.circuitBreakers.slice(0, 7).map(breaker => <div key={breaker.merchantId} className="rounded-lg border border-slate-800 bg-slate-900/40 p-3"><div className="flex items-center justify-between gap-2"><span className="font-mono text-xs text-slate-300">{breaker.merchantId}</span><span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", breaker.active ? "border-rose-400/30 bg-rose-400/10 text-rose-300" : "border-slate-600 bg-slate-800 text-slate-400")}>{breaker.state}</span></div><p className="mt-1 truncate text-[11px] text-slate-500">{breaker.reason ?? "No elevated activity."}</p></div>)}</div></section></div>
        <section className="panel mt-4 overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-4"><div><p className="section-title">Threat feed</p><p className="mt-1 text-xs text-slate-500">Latest decisions with explainable signals</p></div><span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Auto-refresh · 2.5s</span></div><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead className="bg-slate-950/30 text-[10px] uppercase tracking-[0.14em] text-slate-500"><tr><th className="px-4 py-3 font-medium">Time</th><th className="px-4 py-3 font-medium">Transaction</th><th className="px-4 py-3 font-medium">Entity path</th><th className="px-4 py-3 font-medium">Risk</th><th className="px-4 py-3 font-medium">Decision</th><th className="px-4 py-3 font-medium">Dominant signal</th></tr></thead><tbody>{feed.map(item => <tr key={item.transaction.transactionId} className="border-t border-slate-800/90 text-xs hover:bg-slate-900/40"><td className="px-4 py-3 font-mono text-slate-500">{new Date(item.transaction.timestamp).toLocaleTimeString()}</td><td className="px-4 py-3 font-mono text-cyan-200">{item.transaction.transactionId}</td><td className="px-4 py-3 text-slate-400">{item.transaction.userId} <span className="text-slate-600">→</span> {item.transaction.merchantId}</td><td className="px-4 py-3"><span className={cn("font-semibold", item.risk.riskScore >= 80 ? "text-rose-300" : item.risk.riskScore >= 60 ? "text-amber-300" : "text-cyan-200")}>{item.risk.riskScore}</span><span className="text-slate-600"> /100</span></td><td className="px-4 py-3"><span className={cn("rounded-full border px-2 py-1 text-[10px] font-semibold", decisionClasses[item.decision])}>{item.decision}</span></td><td className="max-w-[280px] truncate px-4 py-3 text-slate-500">{item.risk.signals[0] ?? "No elevated signals"}</td></tr>)}</tbody></table></div></section>
      </main>
      {selected && <IncidentDrawer incident={selected} onClose={() => setSelected(null)} onEnrich={() => enrich.mutate({ incidentId: selected.id })} loading={enrich.isPending} />}
    </div>
  );
}
