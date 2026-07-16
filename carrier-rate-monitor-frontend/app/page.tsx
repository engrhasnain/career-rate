"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
const AUTO_MONITOR_INTERVAL_MS = 8000;

type AgentStep = {
  stage: string;
  label: string;
  detail: string;
};

type CheckResult = {
  rate: number;
  threshold: number;
  email_sent: boolean;
  steps?: AgentStep[];
};

type AppSettings = {
  rate_threshold: number;
  notify_email_to: string;
  lane_label: string;
  carrier_source: string;
};

type CheckRow = {
  id: string;
  time: string;
  rate: number;
  emailSent: boolean;
};

type LogEntry = AgentStep & { status: "active" | "done" };

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stageIcon(stage: string, label: string) {
  if (stage === "scrape") return "🔎";
  if (stage === "analyze") return "🧠";
  if (stage === "notify") return label.toLowerCase().includes("no alert") ? "🔕" : "📧";
  return "•";
}

function AgentActivityLog({
  log,
  idleHint,
}: {
  log: LogEntry[];
  idleHint: string;
}) {
  if (!log.length) {
    return <p className="text-xs text-[var(--ct-muted)]">{idleHint}</p>;
  }
  return (
    <ul className="space-y-3">
      {log.map((step, i) => (
        <li key={`${step.stage}-${i}`} className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center">
            {step.status === "active" ? (
              <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--ct-orange)] border-t-transparent" />
            ) : (
              <span className="text-[13px] leading-none">
                {stageIcon(step.stage, step.label)}
              </span>
            )}
          </span>
          <span>
            <span className="block font-mono text-[13px] font-medium text-[var(--ct-ink)]">
              {step.label}
            </span>
            <span className="block font-mono text-[12px] text-[var(--ct-muted)] break-all">
              {step.detail}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const HOW_IT_WORKS = [
  {
    icon: "🔎",
    title: "1. Scrape",
    copy: "Agent pulls the live spot rate from the carrier's rate feed for this lane.",
  },
  {
    icon: "🧠",
    title: "2. Analyze",
    copy: "Compares the rate against your threshold to decide if it's worth flagging.",
  },
  {
    icon: "📧",
    title: "3. Notify",
    copy: "At or below threshold, an alert email goes out automatically.",
  },
];

function formatMoney(value: number | null) {
  if (value === null) return "—";
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  });
}

function RateHistoryChart({
  points,
  threshold,
}: {
  points: number[];
  threshold: number;
}) {
  const width = 640;
  const height = 220;
  const padX = 16;
  const padY = 28;

  const { path, thresholdY } = useMemo(() => {
    const values = points.length ? points : [threshold];
    const lo = Math.min(...values, threshold) - 40;
    const hi = Math.max(...values, threshold) + 40;
    const span = hi - lo || 1;
    const step =
      values.length > 1 ? (width - padX * 2) / (values.length - 1) : 0;

    const coords = values.map((v, i) => {
      const x = padX + i * step;
      const y = height - padY - ((v - lo) / span) * (height - padY * 2);
      return { x, y };
    });

    const d = coords
      .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(" ");

    const tY =
      height - padY - ((threshold - lo) / span) * (height - padY * 2);

    return { path: d, thresholdY: tY };
  }, [points, threshold]);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-[220px]"
      role="img"
      aria-label={`Rate history chart, threshold $${threshold.toFixed(0)}`}
    >
      <line
        x1={padX}
        x2={width - padX}
        y1={thresholdY}
        y2={thresholdY}
        stroke="#d64545"
        strokeWidth="1.5"
        strokeDasharray="5 5"
      />
      <path
        d={path}
        fill="none"
        stroke="#3b82f6"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Home() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [history, setHistory] = useState<CheckRow[]>([]);
  const [latest, setLatest] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thresholdInput, setThresholdInput] = useState("1300");
  const [emailInput, setEmailInput] = useState("you@example.com");
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [autoMonitor, setAutoMonitor] = useState(false);
  const loadingRef = useRef(false);

  const activeThreshold = settings?.rate_threshold ?? 1300;
  const currentRate = latest?.rate ?? null;
  const checksToday = history.length;
  const alertsSent = history.filter((h) => h.emailSent).length;
  const chartPoints = history.map((h) => h.rate);
  const recentRows = [...history].reverse().slice(0, 8);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/settings`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data: AppSettings) => {
        if (cancelled) return;
        setSettings(data);
        setThresholdInput(String(data.rate_threshold));
        setEmailInput(data.notify_email_to);
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            "Couldn't reach the backend. Check it's running on the configured API URL."
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const runCheck = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    setLog([]);
    try {
      const res = await fetch(`${API_URL}/check-rate`, { method: "POST" });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data: CheckResult = await res.json();

      for (const step of data.steps ?? []) {
        setLog((prev) => [...prev, { ...step, status: "active" }]);
        await delay(550);
        setLog((prev) =>
          prev.map((s) =>
            s.stage === step.stage && s.status === "active"
              ? { ...s, status: "done" }
              : s
          )
        );
        await delay(150);
      }

      setLatest(data);
      setHistory((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
          rate: data.rate,
          emailSent: data.email_sent,
        },
      ]);
    } catch {
      setError(
        "Couldn't reach the backend. Check it's running on the configured API URL."
      );
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!autoMonitor) return;
    runCheck();
    const id = setInterval(runCheck, AUTO_MONITOR_INTERVAL_MS);
    return () => clearInterval(id);
  }, [autoMonitor, runCheck]);

  async function handleSaveSettings() {
    const thresholdValue = Number(thresholdInput);
    if (!Number.isFinite(thresholdValue) || thresholdValue <= 0) {
      setError("Enter a valid threshold amount.");
      return;
    }
    setSettingsSaving(true);
    setSettingsSaved(false);
    try {
      const res = await fetch(`${API_URL}/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rate_threshold: thresholdValue,
          notify_email_to: emailInput,
        }),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data: AppSettings = await res.json();
      setSettings(data);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } catch {
      setError(
        "Couldn't save settings. Check the backend is running on the configured API URL."
      );
    } finally {
      setSettingsSaving(false);
    }
  }

  const statusLabel = loading
    ? "agent running"
    : autoMonitor
      ? "monitoring live"
      : "agent ready";

  return (
    <main className="min-h-screen w-full px-4 py-6 sm:px-8 lg:px-10 lg:py-8">
      <div className="mx-auto max-w-6xl animate-fade-up">
        {/* Brand bar */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center rounded-2xl border border-white/50 bg-white/80 px-4 py-2.5 shadow-sm backdrop-blur-md">
            <Image
              src="/zenthic-logo.jpeg"
              alt="Zenthic"
              width={250}
              height={250}
              className="h-12 w-auto object-contain"
              priority
              unoptimized
            />
          </div>
          <p className="text-sm text-[var(--ct-ink)]/70">
            Autonomous rate agent · scrape → analyze → notify
          </p>
        </header>

        {/* Page header */}
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--ct-ink)] sm:text-3xl">
              Carrier rate monitor
            </h1>
            <p className="mt-1 text-sm text-[var(--ct-muted)]">
              Lane: {settings?.lane_label ?? "loading..."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-[var(--ct-success-bg)] px-3 py-1.5 text-xs font-medium text-[var(--ct-success)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--ct-success)] animate-pulse-dot" />
              {statusLabel}
            </span>
          </div>
        </div>

        {/* How it works */}
        <section className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {HOW_IT_WORKS.map((s) => (
            <div
              key={s.title}
              className="rounded-2xl border border-[var(--ct-border)] bg-[var(--ct-card)] p-4 shadow-sm backdrop-blur-sm"
            >
              <p className="text-lg leading-none">{s.icon}</p>
              <p className="mt-2 text-sm font-medium text-[var(--ct-ink)]">
                {s.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ct-muted)]">
                {s.copy}
              </p>
            </div>
          ))}
        </section>

        {/* Metric cards */}
        <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "Current rate", value: formatMoney(currentRate) },
            { label: "Threshold", value: formatMoney(activeThreshold) },
            { label: "Checks today", value: String(checksToday) },
            { label: "Alerts sent", value: String(alertsSent) },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-2xl border border-[var(--ct-border)] bg-[var(--ct-card)] p-4 shadow-sm backdrop-blur-sm"
            >
              <p className="text-xs text-[var(--ct-muted)]">{m.label}</p>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[var(--ct-ink)]">
                {m.value}
              </p>
            </div>
          ))}
        </section>

        {/* Chart + settings */}
        <section className="mb-4 grid gap-3 lg:grid-cols-[1.7fr_1fr]">
          <div className="rounded-2xl border border-[var(--ct-border)] bg-[var(--ct-card)] p-5 shadow-sm backdrop-blur-sm">
            <p className="mb-2 text-sm font-medium text-[var(--ct-ink)]">
              Rate history
            </p>
            {history.length === 0 ? (
              <div className="flex h-[220px] flex-col items-center justify-center gap-1 text-center">
                <p className="text-sm text-[var(--ct-muted)]">No checks yet</p>
                <p className="text-xs text-[var(--ct-muted)]">
                  Run the agent below to pull the first live rate.
                </p>
              </div>
            ) : (
              <RateHistoryChart points={chartPoints} threshold={activeThreshold} />
            )}
          </div>

          <div className="rounded-2xl border border-[var(--ct-border)] bg-[var(--ct-card)] p-5 shadow-sm backdrop-blur-sm">
            <p className="mb-4 text-sm font-medium text-[var(--ct-ink)]">
              Alert settings
            </p>
            <div className="mb-4 rounded-xl bg-black/[0.03] px-3 py-2.5">
              <p className="text-[11px] uppercase tracking-wide text-[var(--ct-muted)]">
                Source
              </p>
              <p className="break-all font-mono text-[12px] text-[var(--ct-ink)]">
                {settings?.carrier_source ?? "loading..."}
              </p>
            </div>
            <label className="mb-3 block">
              <span className="mb-1.5 block text-xs text-[var(--ct-muted)]">
                Threshold ($)
              </span>
              <input
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className="h-10 w-full rounded-xl border border-black/10 bg-white px-3 text-sm outline-none ring-[var(--ct-orange)] focus:ring-2"
              />
            </label>
            <label className="mb-4 block">
              <span className="mb-1.5 block text-xs text-[var(--ct-muted)]">
                Notify email
              </span>
              <input
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="h-10 w-full rounded-xl border border-black/10 bg-white px-3 text-sm outline-none ring-[var(--ct-orange)] focus:ring-2"
              />
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={settingsSaving}
                className="h-9 rounded-lg bg-[var(--ct-ink)] px-4 text-xs font-medium text-white transition hover:bg-black disabled:opacity-50"
              >
                {settingsSaving ? "Saving..." : "Save settings"}
              </button>
              {settingsSaved && (
                <span className="text-xs font-medium text-[var(--ct-success)]">
                  Saved — next checks use this
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Agent activity */}
        <section className="mb-4 rounded-2xl border border-[var(--ct-border)] bg-[var(--ct-card)] p-5 shadow-sm backdrop-blur-sm">
          <p className="mb-4 text-sm font-medium text-[var(--ct-ink)]">
            Agent activity
          </p>
          <AgentActivityLog
            log={log}
            idleHint="Run a check to watch the agent scrape, analyze, and notify in real time."
          />
        </section>

        {/* Recent checks */}
        <section className="mb-5 rounded-2xl border border-[var(--ct-border)] bg-[var(--ct-card)] p-5 shadow-sm backdrop-blur-sm">
          <p className="mb-4 text-sm font-medium text-[var(--ct-ink)]">
            Recent checks
          </p>
          {recentRows.length === 0 ? (
            <p className="text-sm text-[var(--ct-muted)]">
              No checks yet — run the agent to see results here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="text-xs text-[var(--ct-muted)]">
                    <th className="pb-3 font-medium">time</th>
                    <th className="pb-3 font-medium">rate</th>
                    <th className="pb-3 font-medium">status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentRows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-t border-black/[0.06] text-[var(--ct-ink)]"
                    >
                      <td className="py-3 font-mono text-[13px]">{row.time}</td>
                      <td className="py-3 font-mono text-[13px]">
                        {formatMoney(row.rate)}
                      </td>
                      <td className="py-3">
                        {row.emailSent ? (
                          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ct-success)]">
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              aria-hidden
                            >
                              <path
                                d="M4 6h16v12H4V6zm0 0l8 7 8-7"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            alert sent
                          </span>
                        ) : (
                          <span className="text-[13px] text-[var(--ct-muted)]">
                            no alert
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {error && (
          <p className="mb-4 rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={runCheck}
            disabled={loading}
            className="h-11 min-w-[180px] rounded-xl bg-[var(--ct-ink)] px-6 text-sm font-medium text-white transition hover:bg-black disabled:opacity-50"
          >
            {loading ? "Agent running..." : "Run agent check"}
          </button>
          <button
            onClick={() => setAutoMonitor((v) => !v)}
            className="h-11 min-w-[180px] rounded-xl border border-[var(--ct-ink)]/20 bg-white/70 px-6 text-sm font-medium text-[var(--ct-ink)] transition hover:bg-white"
          >
            {autoMonitor
              ? "Stop monitoring"
              : `Start monitoring (every ${AUTO_MONITOR_INTERVAL_MS / 1000}s)`}
          </button>
        </div>
      </div>
    </main>
  );
}
