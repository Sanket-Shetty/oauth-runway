"use client";
import { useEffect, useState } from "react";
import { EFFORTS, MODEL_CHOICES, MODEL_ID, looksLikeKey, type Effort } from "@/lib/models";
import { maskKey, onSettingsChange, readSettings, writeSettings, type AgentSettings as S } from "@/lib/agent-settings";

type Config = { sharedKey: boolean; sharedModel: string };

const label = (id: string) => MODEL_CHOICES.find((m) => m.id === id)?.label ?? id;

/**
 * "Use your own Anthropic API key": key, model and effort for the live agent.
 * The key never leaves this browser except as a header on the visitor's own research requests.
 */
export default function AgentSettings({ defaultOpen = false, onSaved, cta }: { defaultOpen?: boolean; onSaved?: () => void; cta?: string }) {
  const [s, setS] = useState<S | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [draftKey, setDraftKey] = useState("");
  const [show, setShow] = useState(false);
  const [custom, setCustom] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = () => {
      const r = readSettings();
      setS(r);
      setCustom(!MODEL_CHOICES.some((m) => m.id === r.model));
    };
    load();
    fetch("/api/config", { cache: "no-store" }).then((r) => r.json()).then(setCfg).catch(() => setCfg(null));
    return onSettingsChange(load);
  }, []);

  if (!s) return <div className="agent-settings-slot" aria-hidden />;

  const save = (next: Partial<S>) => {
    const merged = { ...s, ...next };
    setS(merged);
    writeSettings(merged);
  };
  const saveKey = () => {
    const k = draftKey.trim();
    if (!looksLikeKey(k)) return setErr("An Anthropic API key starts with sk-ant-.");
    setErr(null);
    setDraftKey("");
    save({ apiKey: k });
    onSaved?.();
  };
  const choice = MODEL_CHOICES.find((m) => m.id === s.model);
  const status = s.apiKey
    ? `Your key · ${label(s.model)}`
    : cfg?.sharedKey ? `Shared demo key · ${label(cfg.sharedModel)}` : "No key added";

  return (
    <details className="panel agent-settings" open={defaultOpen || undefined}>
      <summary>
        <span>Use your own Anthropic API key and model</span>
        <span className={`pill ${s.apiKey ? "d-easy" : cfg && !cfg.sharedKey ? "d-gated" : "neutral"}`}>{status}</span>
      </summary>
      <div className="as-body">
        <p className="small muted">
          {cfg && !cfg.sharedKey
            ? "This site has no shared key, so the agent runs on yours. Library guides work without one."
            : "Optional. Without a key, the agent runs on this site’s shared demo key with a cheap model and an hourly limit."}{" "}
          Your key stays in this browser and is sent only with your own research requests, over HTTPS. The server uses it for that run
          and never stores or logs it. Get a key in the{" "}
          <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">Claude Console</a>.
        </p>

        <div className="as-row">
          <label className="as-label" htmlFor="as-key">API key</label>
          {s.apiKey ? (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <span className="mono small">{maskKey(s.apiKey)}</span>
              <button type="button" className="btn xs ghost" onClick={() => save({ apiKey: "", remember: false })}>Remove</button>
            </div>
          ) : (
            <form className="row as-key" onSubmit={(e) => { e.preventDefault(); saveKey(); }} autoComplete="off">
              <input
                id="as-key" type={show ? "text" : "password"} value={draftKey} onChange={(e) => setDraftKey(e.target.value)}
                placeholder="sk-ant-…" spellCheck={false} autoComplete="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" suppressHydrationWarning
              />
              <button type="button" className="btn xs ghost" onClick={() => setShow((v) => !v)}>{show ? "Hide" : "Show"}</button>
              <button type="submit" className="btn xs primary">{cta ?? "Save key"}</button>
            </form>
          )}
        </div>
        {err && <p className="small" style={{ color: "var(--gated)" }}>{err}</p>}
        <label className="small row as-remember" style={{ gap: 6 }}>
          <input type="checkbox" checked={s.remember} onChange={(e) => save({ remember: e.target.checked })} suppressHydrationWarning />
          Remember on this device (otherwise it’s forgotten when you close the tab)
        </label>

        <div className="as-row">
          <label className="as-label" htmlFor="as-model">Model</label>
          <div className="as-model">
            <select
              id="as-model" value={custom ? "__custom" : s.model} suppressHydrationWarning
              onChange={(e) => {
                if (e.target.value === "__custom") return setCustom(true);
                setCustom(false);
                save({ model: e.target.value });
              }}
            >
              {MODEL_CHOICES.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.perGuide} per guide</option>)}
              <option value="__custom">Other model ID…</option>
            </select>
            {custom && (
              <input
                aria-label="Model ID" defaultValue={choice ? "" : s.model} placeholder="claude-…" spellCheck={false} autoComplete="off"
                onBlur={(e) => { const v = e.target.value.trim(); if (MODEL_ID.test(v)) save({ model: v }); }}
              />
            )}
          </div>
        </div>
        <p className="tiny muted">
          {choice ? `${choice.note} Research stops at about $${choice.cap.toFixed(2)} of spend and the guide is written.` : "Costs are estimated with typical prices for that model family."}{" "}
          Model and effort apply only when you use your own key.
        </p>

        <div className="as-row">
          <span className="as-label">Effort</span>
          <div className="seg-ctl" role="group" aria-label="Effort">
            {EFFORTS.map((e) => (
              <button key={e} type="button" className={s.effort === e ? "on" : ""} aria-pressed={s.effort === e} onClick={() => save({ effort: e as Effort })}>{e}</button>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}
