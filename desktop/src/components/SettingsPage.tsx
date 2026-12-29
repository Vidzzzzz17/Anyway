import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Cpu,
  ExternalLink,
  GitBranch,
  Info,
  Loader2,
  Palette,
  Search,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { api, errorMessage, type AiProvider, type ModelCatalog, type ModelInfo, type Settings, type Theme, type UpdateState } from "../bridge";

type Section = "general" | "appearance" | "models" | "agents" | "source" | "about";

type Props = {
  settings: Settings;
  catalog: ModelCatalog | null;
  updateState: UpdateState | null;
  onUpdateState: (state: UpdateState) => void;
  onClose: () => void;
  onChange: (settings: Settings) => void;
  onRefreshModels: () => Promise<void>;
  onError: (message: string) => void;
};

type Message = { tone: "ok" | "error"; text: string };

const sections: { id: Section; label: string; icon: typeof SettingsIcon }[] = [
  { id: "general", label: "General", icon: SettingsIcon },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "models", label: "Models", icon: Cpu },
  { id: "agents", label: "Agents", icon: Sparkles },
  { id: "source", label: "Source Control", icon: GitBranch },
  { id: "about", label: "About", icon: Info },
];

function ProviderKeyForm(props: {
  provider: "gateway" | "openrouter" | "groq" | "gemini";
  label: string;
  docsUrl: string;
  saved: boolean;
  savedLabel: string;
  placeholder: string;
  model?: string;
  message: Message | null;
  busy: string | null;
  onBusy: (value: string | null) => void;
  onMessage: (message: Message | null) => void;
  onSettings: (settings: Settings) => void;
}) {
  const [key, setKey] = useState("");
  const prefix = props.provider;

  const save = async () => {
    if (key.trim().length < 8) {
      props.onMessage({ tone: "error", text: "That key looks too short. Paste the full key." });
      return;
    }
    props.onBusy(`${prefix}-save`);
    props.onMessage(null);
    try {
      const next = await api.settings.setKey(props.provider, key.trim());
      setKey("");
      props.onSettings(next);
      props.onMessage({ tone: "ok", text: "Key stored locally with Windows DPAPI encryption." });
    } catch (error) {
      props.onMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      props.onBusy(null);
    }
  };

  const test = async () => {
    props.onBusy(`${prefix}-test`);
    props.onMessage(null);
    try {
      const result = await api.ai.test({ provider: props.provider, key: key.trim() || undefined, model: props.model });
      props.onMessage({ tone: "ok", text: `${props.label} reachable — ${result.model} responded.` });
    } catch (error) {
      props.onMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      props.onBusy(null);
    }
  };

  const clear = async () => {
    props.onBusy(`${prefix}-clear`);
    props.onMessage(null);
    try {
      const next = await api.settings.clearKey(props.provider);
      props.onSettings(next);
      props.onMessage({ tone: "ok", text: "Saved key removed from this device." });
    } catch (error) {
      props.onMessage({ tone: "error", text: errorMessage(error) });
    } finally {
      props.onBusy(null);
    }
  };

  return (
    <div className="settings-group">
      <div className="settings-group-title">
        {props.label}
        {props.saved ? (
          <span className="settings-badge is-ok">
            <ShieldCheck size={11} /> Key saved
          </span>
        ) : (
          <span className="settings-badge">No key</span>
        )}
      </div>
      <div className="settings-card">
        <div className="settings-row is-stacked">
          <label className="settings-label" htmlFor={`key-${prefix}`}>
            API key
          </label>
          <div className="key-row">
            <input
              id={`key-${prefix}`}
              type="password"
              spellCheck={false}
              autoComplete="off"
              value={key}
              placeholder={props.saved ? "•••••••••••• (saved)" : props.placeholder}
              onChange={(event) => setKey(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void save();
              }}
            />
            <button type="button" className="primary-button" onClick={() => void save()} disabled={props.busy !== null || !key.trim()}>
              {props.busy === `${prefix}-save` ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
              Save
            </button>
          </div>
          <div className="settings-inline">
            <button type="button" className="link-button" onClick={() => void api.shell.openExternal(props.docsUrl)}>
              Create a key <ExternalLink size={12} />
            </button>
            <span className="dot-sep">·</span>
            <span className="muted">{props.savedLabel}</span>
          </div>
        </div>
        <div className="settings-row">
          <div>
            <div className="settings-row-title">Connection</div>
            <div className="settings-row-note">Test the selected model with this key.</div>
          </div>
          <div className="settings-row-actions">
            {props.saved ? (
              <button type="button" className="ghost-button danger" onClick={() => void clear()} disabled={props.busy !== null}>
                {props.busy === `${prefix}-clear` ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                Remove
              </button>
            ) : null}
            <button type="button" className="ghost-button" onClick={() => void test()} disabled={props.busy !== null || (!props.saved && !key.trim())}>
              {props.busy === `${prefix}-test` ? <Loader2 size={13} className="spin" /> : <Zap size={13} />}
              Test connection
            </button>
          </div>
        </div>
        {props.message ? <div className={`form-message is-${props.message.tone}`}>{props.message.text}</div> : null}
      </div>
    </div>
  );
}

function Switch(props: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      className={`switch${props.checked ? " is-on" : ""}`}
      onClick={() => props.onChange(!props.checked)}
    >
      <span />
    </button>
  );
}

export function SettingsPage(props: Props) {
  const [section, setSection] = useState<Section>("general");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, Message | null>>({});
  const [ollamaUrl, setOllamaUrl] = useState(props.settings.ollamaUrl);
  const [customProvider, setCustomProvider] = useState<AiProvider>(props.settings.provider);
  const [customModel, setCustomModel] = useState(props.settings.model);
  const [banner, setBanner] = useState(true);

  useEffect(() => {
    setOllamaUrl(props.settings.ollamaUrl);
    setCustomProvider(props.settings.provider);
    setCustomModel(props.settings.model);
  }, [props.settings.ollamaUrl, props.settings.provider, props.settings.model]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.onClose]);

  const apply = async (patch: Partial<Settings>) => {
    try {
      const next = await api.settings.setPreference(patch);
      props.onChange(next);
    } catch (error) {
      props.onError(errorMessage(error));
    }
  };

  const selected = props.settings.model;
  const modelsByProvider = useMemo(() => {
    const map = new Map<AiProvider, ModelInfo[]>();
    for (const model of props.catalog?.models ?? []) {
      const list = map.get(model.provider) ?? [];
      list.push(model);
      map.set(model.provider, list);
    }
    return map;
  }, [props.catalog]);

  const note = (key: string) => messages[key];
  const setMessage = (key: string) => (message: Message | null) =>
    setMessages((prev) => ({ ...prev, [key]: message }));

  const selectModel = async (model: ModelInfo) => {
    await apply({ provider: model.provider, model: model.id });
    setCustomProvider(model.provider);
    setCustomModel(model.id);
  };

  const saveOllamaUrl = async () => {
    setBusy("ollama-url");
    try {
      const next = await api.settings.setPreference({ ollamaUrl: ollamaUrl.trim() });
      props.onChange(next);
      await props.onRefreshModels();
      setMessages((prev) => ({
        ...prev,
        ollama: { tone: "ok", text: "Ollama URL saved. Installed models were refreshed." },
      }));
    } catch (error) {
      setMessages((prev) => ({ ...prev, ollama: { tone: "error", text: errorMessage(error) } }));
    } finally {
      setBusy(null);
    }
  };

  const testOllama = async () => {
    setBusy("ollama-test");
    setMessages((prev) => ({ ...prev, ollama: null }));
    try {
      const result = await api.ai.test({
        provider: "ollama",
        url: ollamaUrl.trim(),
        model: props.settings.provider === "ollama" ? selected : undefined,
      });
      const list = result.models?.length ? ` Installed: ${result.models.slice(0, 6).join(", ")}.` : "";
      setMessages((prev) => ({
        ...prev,
        ollama: { tone: "ok", text: `Ollama is running — ${result.model} is ready.${list}` },
      }));
      await props.onRefreshModels();
    } catch (error) {
      setMessages((prev) => ({ ...prev, ollama: { tone: "error", text: errorMessage(error) } }));
    } finally {
      setBusy(null);
    }
  };

  const applyCustom = async () => {
    if (!customModel.trim()) {
      setMessages((prev) => ({ ...prev, custom: { tone: "error", text: "Enter a model ID." } }));
      return;
    }
    await apply({ provider: customProvider, model: customModel.trim() });
    setMessages((prev) => ({ ...prev, custom: { tone: "ok", text: `Default model set to ${customModel.trim()}.` } }));
  };

  const visibleSections = sections.filter((item) =>
    query.trim() ? item.label.toLowerCase().includes(query.trim().toLowerCase()) : true,
  );

  const themeOptions: { id: Theme; label: string }[] = [
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
    { id: "system", label: "System" },
  ];

  return (
    <div className="settings-page">
      <aside className="settings-nav">
        <button type="button" className="settings-back" onClick={props.onClose}>
          <ArrowLeft size={15} />
          Back
        </button>
        <div className="settings-search">
          <Search size={14} />
          <input
            value={query}
            placeholder="Search Settings"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="settings-nav-list">
          {visibleSections.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                key={item.id}
                className={`settings-nav-item${section === item.id ? " is-active" : ""}`}
                onClick={() => setSection(item.id)}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <div className="settings-nav-foot">
          <div className="settings-user">
            <span className="settings-avatar">A</span>
            <div>
              <div className="settings-user-name">Local workspace</div>
              <div className="settings-user-sub">Anyway {props.settings.version ? `v${props.settings.version}` : ""}</div>
            </div>
            <SettingsIcon size={14} />
          </div>
        </div>
      </aside>

      <main className="settings-main">
        <div className="settings-content">
          {section === "general" ? (
            <>
              {banner ? (
                <div className="settings-banner">
                  <div>
                    <strong>{props.catalog?.ollama.available || props.settings.groqKeySet || props.settings.geminiKeySet || props.settings.openrouterKeySet ? "Free models are ready" : "Connect a free model (no Ollama needed)"}</strong>
                    <p>
                      {props.catalog?.ollama.available || props.settings.groqKeySet || props.settings.geminiKeySet || props.settings.openrouterKeySet
                        ? "You can switch freely between Groq, Google Gemini, OpenRouter :free, or local Ollama."
                        : "Add a free Groq, Google Gemini, or OpenRouter key — no Ollama install or credit card required."}
                    </p>
                  </div>
                  <div className="settings-banner-actions">
                    <button type="button" className="ghost-button" onClick={() => setSection("models")}>
                      Open Models
                    </button>
                    <button type="button" className="icon-button" onClick={() => setBanner(false)} title="Dismiss">
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ) : null}

              <h1>General</h1>

              <div className="settings-group">
                <div className="settings-group-title">Startup</div>
                <div className="settings-card">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Restore last folder</div>
                      <div className="settings-row-note">Reopen your most recent workspace when Anyway starts.</div>
                    </div>
                    <Switch
                      label="Restore last folder"
                      checked={props.settings.autoOpenFolder}
                      onChange={(checked) => void apply({ autoOpenFolder: checked })}
                    />
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Default agent mode</div>
                      <div className="settings-row-note">Build edits files after review; Plan only outlines changes.</div>
                    </div>
                    <select
                      className="settings-select"
                      value={props.settings.defaultMode}
                      onChange={(event) => void apply({ defaultMode: event.target.value as "Agent" | "Plan" })}
                    >
                      <option value="Agent">Build</option>
                      <option value="Plan">Plan</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="settings-group">
                <div className="settings-group-title">Workspace</div>
                <div className="settings-card">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Review-first edits</div>
                      <div className="settings-row-note">Every proposal opens as a diff. Nothing touches disk until you press Accept.</div>
                    </div>
                    <span className="settings-badge is-ok">
                      <ShieldCheck size={11} /> Always on
                    </span>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {section === "appearance" ? (
            <>
              <h1>Appearance</h1>
              <div className="settings-group">
                <div className="settings-group-title">Theme</div>
                <div className="settings-card">
                  <div className="theme-options">
                    {themeOptions.map((option) => (
                      <button
                        type="button"
                        key={option.id}
                        className={`theme-option${props.settings.theme === option.id ? " is-active" : ""}`}
                        onClick={() => void apply({ theme: option.id })}
                      >
                        <span className={`theme-swatch is-${option.id}`} />
                        <span>{option.label}</span>
                        {props.settings.theme === option.id ? <Check size={13} /> : null}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="settings-group">
                <div className="settings-group-title">Editor</div>
                <div className="settings-card">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Font size</div>
                      <div className="settings-row-note">Applies to the code editor and diffs.</div>
                    </div>
                    <div className="font-size-control">
                      <input
                        type="range"
                        min={11}
                        max={20}
                        value={props.settings.fontSize}
                        onChange={(event) => void apply({ fontSize: Number(event.target.value) })}
                      />
                      <span>{props.settings.fontSize}px</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {section === "models" ? (
            <>
              <h1>Models</h1>
              <p className="settings-lead">
                Pick a free local model, a free hosted model, or your premium gateway model. The selected model is used by the chat
                agent.
              </p>

              <div className="settings-group">
                <div className="settings-group-title">
                  <span>Model catalog</span>
                  <button type="button" className="text-button" onClick={() => void props.onRefreshModels()}>
                    Refresh
                  </button>
                </div>
                <div className="settings-card">
                  {(["groq", "gemini", "openrouter", "ollama", "gateway"] as AiProvider[]).map((provider) => {
                    const providerInfo = props.catalog?.providers.find((item) => item.id === provider);
                    const list = modelsByProvider.get(provider) ?? [];
                    return (
                      <div className="model-catalog-group" key={provider}>
                        <div className="model-catalog-head">
                          <div>
                            <div className="settings-row-title">
                              {providerInfo?.name ?? provider}
                              <span className="settings-badge">{providerInfo?.subtitle ?? ""}</span>
                            </div>
                            {provider === "ollama" ? (
                              <div className="settings-row-note">
                                {props.catalog?.ollama.available
                                  ? `Running · ${props.catalog.ollama.models.length} model${props.catalog.ollama.models.length === 1 ? "" : "s"} installed`
                                  : "Not detected — install Ollama to run free models locally."}
                              </div>
                            ) : (
                              <div className="settings-row-note">{providerInfo?.hint}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => void api.shell.openExternal(providerInfo?.docsUrl ?? "https://ollama.com/download")}
                          >
                            {provider === "ollama" ? "Install" : "Keys"} <ExternalLink size={12} />
                          </button>
                        </div>
                        <div className="model-list">
                          {list.length === 0 ? (
                            <div className="model-list-empty">
                              {provider === "ollama"
                                ? "No local models found. Run `ollama pull qwen2.5-coder:7b` in a terminal."
                                : "No models available."}
                            </div>
                          ) : (
                            list.map((model) => (
                              <button
                                type="button"
                                key={model.id}
                                className={`model-list-row${selected === model.id ? " is-active" : ""}`}
                                onClick={() => void selectModel(model)}
                              >
                                <span className="model-dot" data-provider={model.provider} />
                                <span className="model-list-main">
                                  <span className="model-list-name">{model.name}</span>
                                  <span className="model-list-id">{model.id}</span>
                                </span>
                                {model.free ? <span className="free-badge">Free</span> : null}
                                <span className={`radio${selected === model.id ? " is-on" : ""}`} />
                              </button>
                            ))
                          )}
                        </div>
                        {provider === "ollama" ? (
                          <>
                            <div className="settings-row is-stacked">
                              <label className="settings-label" htmlFor="ollama-url">
                                Ollama server URL
                              </label>
                              <div className="key-row">
                                <input
                                  id="ollama-url"
                                  value={ollamaUrl}
                                  spellCheck={false}
                                  onChange={(event) => setOllamaUrl(event.target.value)}
                                />
                                <button type="button" className="ghost-button" onClick={() => void saveOllamaUrl()} disabled={busy !== null}>
                                  {busy === "ollama-url" ? <Loader2 size={13} className="spin" /> : <Server size={13} />}
                                  Save
                                </button>
                                <button type="button" className="ghost-button" onClick={() => void testOllama()} disabled={busy !== null}>
                                  {busy === "ollama-test" ? <Loader2 size={13} className="spin" /> : <Zap size={13} />}
                                  Test
                                </button>
                              </div>
                            </div>
                            {note("ollama") ? <div className={`form-message is-${note("ollama")!.tone}`}>{note("ollama")!.text}</div> : null}
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <ProviderKeyForm
                provider="groq"
                label="Groq key (Free · no Ollama)"
                docsUrl="https://console.groq.com/keys"
                saved={props.settings.groqKeySet}
                savedLabel="Ultra-fast free coding models"
                placeholder="gsk_..."
                model={props.settings.provider === "groq" ? selected : undefined}
                message={note("groq") ?? null}
                busy={busy}
                onBusy={setBusy}
                onMessage={setMessage("groq")}
                onSettings={props.onChange}
              />

              <ProviderKeyForm
                provider="gemini"
                label="Google Gemini key (Free · no Ollama)"
                docsUrl="https://aistudio.google.com/app/apikey"
                saved={props.settings.geminiKeySet}
                savedLabel="Free tier via Google AI Studio"
                placeholder="AIza..."
                model={props.settings.provider === "gemini" ? selected : undefined}
                message={note("gemini") ?? null}
                busy={busy}
                onBusy={setBusy}
                onMessage={setMessage("gemini")}
                onSettings={props.onChange}
              />

              <ProviderKeyForm
                provider="openrouter"
                label="OpenRouter key"
                docsUrl="https://openrouter.ai/keys"
                saved={props.settings.openrouterKeySet}
                savedLabel="Live :free hosted catalog"
                placeholder="sk-or-v1-..."
                model={props.settings.provider === "openrouter" ? selected : undefined}
                message={note("openrouter") ?? null}
                busy={busy}
                onBusy={setBusy}
                onMessage={setMessage("openrouter")}
                onSettings={props.onChange}
              />

              <ProviderKeyForm
                provider="gateway"
                label="Vercel AI Gateway key"
                docsUrl="https://vercel.com/ai-gateway/api-keys"
                saved={props.settings.apiKeySet}
                savedLabel="Premium models"
                placeholder="vck_..."
                model={props.settings.provider === "gateway" ? selected : undefined}
                message={note("gateway") ?? null}
                busy={busy}
                onBusy={setBusy}
                onMessage={setMessage("gateway")}
                onSettings={props.onChange}
              />

              <div className="settings-group">
                <div className="settings-group-title">Custom model ID</div>
                <div className="settings-card">
                  <div className="settings-row is-stacked">
                    <div className="settings-row-note">
                      Any provider model ID works, including other OpenRouter free models.
                    </div>
                    <div className="key-row">
                      <select
                        className="settings-select"
                        value={customProvider}
                        onChange={(event) => setCustomProvider(event.target.value as AiProvider)}
                      >
                        <option value="groq">Groq (Free)</option>
                        <option value="gemini">Google Gemini (Free)</option>
                        <option value="openrouter">OpenRouter</option>
                        <option value="ollama">Ollama</option>
                        <option value="gateway">Vercel AI Gateway</option>
                      </select>
                      <input
                        value={customModel}
                        spellCheck={false}
                        placeholder="provider/model-id"
                        onChange={(event) => setCustomModel(event.target.value)}
                      />
                      <button type="button" className="primary-button" onClick={() => void applyCustom()}>
                        Use
                      </button>
                    </div>
                    {note("custom") ? <div className={`form-message is-${note("custom")!.tone}`}>{note("custom")!.text}</div> : null}
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {section === "agents" ? (
            <>
              <h1>Agents</h1>
              <div className="settings-group">
                <div className="settings-card">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Default mode</div>
                      <div className="settings-row-note">Build proposes file edits. Plan only returns steps.</div>
                    </div>
                    <select
                      className="settings-select"
                      value={props.settings.defaultMode}
                      onChange={(event) => void apply({ defaultMode: event.target.value as "Agent" | "Plan" })}
                    >
                      <option value="Agent">Build</option>
                      <option value="Plan">Plan</option>
                    </select>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Context</div>
                      <div className="settings-row-note">The active file plus up to five other open tabs are shared with the model.</div>
                    </div>
                    <span className="settings-badge">Up to 32k chars</span>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Review required</div>
                      <div className="settings-row-note">Discarding a proposal leaves the file on disk untouched.</div>
                    </div>
                    <span className="settings-badge is-ok">
                      <ShieldCheck size={11} /> Enforced
                    </span>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {section === "source" ? (
            <>
              <h1>Source Control</h1>
              <div className="settings-group">
                <div className="settings-card">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Scoped git actions</div>
                      <div className="settings-row-note">
                        Stage and commit operations run from the open folder and only include its files — parent repositories are
                        never touched.
                      </div>
                    </div>
                    <GitBranch size={16} className="muted" />
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Commit signing</div>
                      <div className="settings-row-note">Anyway uses your existing git configuration for identity and signing.</div>
                    </div>
                    <span className="settings-badge">git CLI</span>
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {section === "about" ? (
            <>
              <h1>About</h1>
              <div className="settings-group">
                <div className="settings-card">
                  <div className="settings-brand">
                    <img src="./icon.png" alt="" draggable={false} />
                    <div>
                      <div className="settings-row-title">Anyway</div>
                      <div className="settings-row-note">The review-first AI code editor for Windows · in development.</div>
                    </div>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Version</div>
                      <div className="settings-row-note">Desktop preview</div>
                    </div>
                    <span className="settings-badge">{props.settings.version ? `v${props.settings.version}` : "dev"}</span>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Auto-download updates</div>
                      <div className="settings-row-note">Downloads and SHA-256 verifies new releases in the background. You still confirm before restarting.</div>
                    </div>
                    <Switch
                      label="Auto-download updates"
                      checked={props.settings.autoDownloadUpdates}
                      onChange={(checked) => void apply({ autoDownloadUpdates: checked })}
                    />
                  </div>
                  <div className="settings-row is-stacked">
                    <div className="settings-row" style={{ padding: 0, border: "none" }}>
                      <div>
                        <div className="settings-row-title">Software updates</div>
                        <div className="settings-row-note">
                          {props.updateState?.message ?? "Checks GitHub Releases and verifies SHA-256 checksums before installing."}
                        </div>
                      </div>
                      <div className="settings-row-actions">
                        {props.updateState?.status === "downloaded" ? (
                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => void api.updates.install().catch((err) => props.onError(errorMessage(err)))}
                          >
                            Install &amp; restart
                          </button>
                        ) : props.updateState?.status === "available" && props.updateState.assetUrl ? (
                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => void api.updates.download().then(props.onUpdateState).catch((err) => props.onError(errorMessage(err)))}
                          >
                            Download v{props.updateState.latestVersion}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="ghost-button"
                            disabled={props.updateState?.status === "checking" || props.updateState?.status === "downloading"}
                            onClick={() => void api.updates.check(false).then(props.onUpdateState).catch((err) => props.onError(errorMessage(err)))}
                          >
                            {props.updateState?.status === "checking" ? <Loader2 size={13} className="spin" /> : null}
                            {props.updateState?.status === "downloading" ? `Downloading ${props.updateState.progress}%` : "Check for updates"}
                          </button>
                        )}
                        {props.updateState?.releaseUrl ? (
                          <button type="button" className="link-button" onClick={() => void api.updates.openRelease().catch(() => {})}>
                            Release <ExternalLink size={12} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">AI SDK</div>
                      <div className="settings-row-note">Groq · Google Gemini · OpenRouter · Ollama · Vercel AI Gateway</div>
                    </div>
                    <button type="button" className="link-button" onClick={() => void api.shell.openExternal("https://vercel.com/ai-gateway")}>
                      Docs <ExternalLink size={12} />
                    </button>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">Keyboard</div>
                      <div className="settings-row-note">Ctrl+, Settings · Ctrl+P Go to File · Ctrl+J Terminal · Ctrl+I Agent</div>
                    </div>
                    <ChevronRight size={14} className="muted" />
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
