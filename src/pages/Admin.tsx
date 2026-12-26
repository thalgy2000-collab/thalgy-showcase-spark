import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Database } from "@/integrations/supabase/types";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  ArrowLeft,
  Download,
  Lock,
  LogOut,
  MessageSquare,
  MousePointerClick,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  Eye,
} from "lucide-react";
import { toast } from "sonner";

type PortfolioEventRow = Database["public"]["Tables"]["portfolio_events"]["Row"];
type ChatMessageRow = Database["public"]["Tables"]["chat_messages"]["Row"];

type PeriodKey = "7d" | "30d" | "90d" | "all";
type ActiveTab = "events" | "chats";

const PERIOD_OPTIONS: Array<{ key: PeriodKey; label: string; days: number | null }> = [
  { key: "7d", label: "7 dias", days: 7 },
  { key: "30d", label: "30 dias", days: 30 },
  { key: "90d", label: "90 dias", days: 90 },
  { key: "all", label: "Tudo", days: null },
];

const EVENT_TYPE_LABELS: Record<string, string> = {
  page_view: "Visualização",
  click: "Clique",
  scroll_depth: "Scroll",
  tab_change: "Aba",
  cert_open: "Certificado",
};

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function formatPageLabel(page: string): string {
  if (page === "/" || page === "/index.html") return "Home (/)";
  return page.replace(/^\//, "").replace(/\.html$/, "");
}

function getMetadataObject(meta: unknown): Record<string, unknown> {
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    return meta as Record<string, unknown>;
  }
  return {};
}

const Admin = () => {
  const { user, loading: authLoading, signIn, signOut } = useAuth();

  // Login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Authorization state
  const [checkingRole, setCheckingRole] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  // Dashboard state
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [activeTab, setActiveTab] = useState<ActiveTab>("events");
  const [events, setEvents] = useState<PortfolioEventRow[]>([]);
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState("");
  const [chatSearch, setChatSearch] = useState("");
  const [eventFilter, setEventFilter] = useState<string>("all");

  // Check admin role in public.user_roles
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setIsAdmin(false);
      setCheckingRole(false);
      setEvents([]);
      setMessages([]);
      return;
    }

    const checkRole = async () => {
      setCheckingRole(true);
      try {
        const { data, error } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "admin")
          .maybeSingle();
        if (cancelled) return;
        if (error) {
          console.warn("[admin] erro ao verificar permissão:", error.message);
          setIsAdmin(false);
        } else {
          setIsAdmin(Boolean(data));
        }
      } finally {
        if (!cancelled) setCheckingRole(false);
      }
    };

    void checkRole();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingData(true);
    setDataError("");

    const selected = PERIOD_OPTIONS.find((p) => p.key === period);
    const sinceIso =
      selected?.days != null
        ? new Date(Date.now() - selected.days * 86_400_000).toISOString()
        : null;

    try {
      let eventsQuery = supabase
        .from("portfolio_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(5000);
      if (sinceIso) {
        eventsQuery = eventsQuery.gte("created_at", sinceIso);
      }

      let messagesQuery = supabase
        .from("chat_messages")
        .select("*")
        .order("created_at", { ascending: true })
        .limit(2000);
      if (sinceIso) {
        messagesQuery = messagesQuery.gte("created_at", sinceIso);
      }

      const [evRes, msgRes] = await Promise.all([eventsQuery, messagesQuery]);

      if (evRes.error) throw new Error(evRes.error.message);
      if (msgRes.error) throw new Error(msgRes.error.message);

      setEvents(evRes.data ?? []);
      setMessages(msgRes.data ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao carregar métricas.";
      setDataError(msg);
      toast.error("Não foi possível carregar os dados do painel.");
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin, period]);

  useEffect(() => {
    if (isAdmin) {
      void loadData();
    }
  }, [isAdmin, loadData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const { error } = await signIn(email.trim(), password);
      if (error) {
        setLoginError(error.message || "E-mail ou senha inválidos.");
      } else {
        setPassword("");
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Falha ao entrar.");
    } finally {
      setLoginLoading(false);
    }
  };

  // Computed metrics
  const metrics = useMemo(() => {
    const uniqueSessions = new Set<string>();
    const pageViewsByPage = new Map<string, number>();
    const sessionOrigin = new Map<string, string>();
    const sessionDevice = new Map<string, string>();
    const scrollSessions = new Map<number, Set<string>>([
      [25, new Set()],
      [50, new Set()],
      [75, new Set()],
      [100, new Set()],
    ]);
    const targetStats = new Map<
      string,
      { event_type: string; page: string; target: string; count: number; sessions: Set<string> }
    >();

    let pageViews = 0;
    let interactions = 0;

    for (const ev of events) {
      uniqueSessions.add(ev.session_id);
      const meta = getMetadataObject(ev.metadata);
      const src = typeof meta.source === "string" && meta.source.trim() ? meta.source.trim() : null;
      const dev = typeof meta.device === "string" && meta.device.trim() ? meta.device.trim() : null;
      if (src && (!sessionOrigin.has(ev.session_id) || sessionOrigin.get(ev.session_id) === "Acesso direto")) {
        sessionOrigin.set(ev.session_id, src);
      }
      if (dev && !sessionDevice.has(ev.session_id)) {
        sessionDevice.set(ev.session_id, dev);
      }

      if (ev.event_type === "page_view") {
        pageViews++;
        pageViewsByPage.set(ev.page, (pageViewsByPage.get(ev.page) ?? 0) + 1);
      } else if (ev.event_type === "scroll_depth") {
        const depth = Number(meta.depth);
        if (scrollSessions.has(depth)) {
          scrollSessions.get(depth)!.add(ev.session_id);
        }
      } else if (
        ev.event_type === "click" ||
        ev.event_type === "tab_change" ||
        ev.event_type === "cert_open"
      ) {
        interactions++;
        const tgt = ev.target || "(sem rótulo)";
        const key = `${ev.event_type}::${ev.page}::${tgt}`;
        let entry = targetStats.get(key);
        if (!entry) {
          entry = {
            event_type: ev.event_type,
            page: ev.page,
            target: tgt,
            count: 0,
            sessions: new Set(),
          };
          targetStats.set(key, entry);
        }
        entry.count++;
        entry.sessions.add(ev.session_id);
      }
    }

    for (const m of messages) {
      uniqueSessions.add(m.session_id);
      const meta = getMetadataObject(m.metadata);
      if (typeof meta.referrer === "string" && meta.referrer.trim() && !sessionOrigin.has(m.session_id)) {
        try {
          const refHost = new URL(meta.referrer).host.replace(/^www\./, "");
          sessionOrigin.set(m.session_id, refHost || meta.referrer);
        } catch {
          sessionOrigin.set(m.session_id, meta.referrer);
        }
      }
    }

    const originCounts = new Map<string, number>();
    for (const sid of uniqueSessions) {
      const originLabel = sessionOrigin.get(sid) ?? "Não registrado (anterior)";
      originCounts.set(originLabel, (originCounts.get(originLabel) ?? 0) + 1);
    }

    const originsChart = Array.from(originCounts.entries())
      .map(([source, sessoes]) => ({ source, sessoes }))
      .sort((a, b) => b.sessoes - a.sessoes)
      .slice(0, 8);

    let desktopSessions = 0;
    let mobileSessions = 0;
    for (const dev of sessionDevice.values()) {
      if (dev === "mobile") mobileSessions++;
      else if (dev === "desktop") desktopSessions++;
    }

    const userQuestions = messages.filter((m) => m.sender === "user").length;
    const chatSessions = new Set(messages.map((m) => m.session_id)).size;

    const pagesChart = Array.from(pageViewsByPage.entries())
      .map(([page, views]) => ({ page: formatPageLabel(page), fullPage: page, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 8);

    const scrollChart = [25, 50, 75, 100].map((depth) => ({
      label: `${depth}%`,
      sessoes: scrollSessions.get(depth)?.size ?? 0,
    }));

    const topTargets = Array.from(targetStats.values())
      .map((item) => ({ ...item, uniqueSessions: item.sessions.size }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    return {
      uniqueSessions: uniqueSessions.size,
      pageViews,
      interactions,
      userQuestions,
      chatSessions,
      pagesChart,
      scrollChart,
      originsChart,
      desktopSessions,
      mobileSessions,
      topTargets,
    };
  }, [events, messages]);

  const groupedChats = useMemo(() => {
    const query = chatSearch.trim().toLowerCase();
    const map = new Map<string, ChatMessageRow[]>();
    for (const m of messages) {
      const list = map.get(m.session_id) ?? [];
      list.push(m);
      map.set(m.session_id, list);
    }

    return Array.from(map.entries())
      .map(([sessionId, items]) => {
        const sorted = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at));
        const firstMeta = getMetadataObject(sorted[0]?.metadata);
        return {
          sessionId,
          messages: sorted,
          startedAt: sorted[0]?.created_at ?? "",
          lastAt: sorted[sorted.length - 1]?.created_at ?? "",
          url: typeof firstMeta.url === "string" ? firstMeta.url : "",
          referrer: typeof firstMeta.referrer === "string" ? firstMeta.referrer : "",
        };
      })
      .filter((group) => {
        if (!query) return true;
        return (
          group.sessionId.toLowerCase().includes(query) ||
          group.messages.some((m) => m.message.toLowerCase().includes(query))
        );
      })
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [messages, chatSearch]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === "all") return events.slice(0, 120);
    return events.filter((e) => e.event_type === eventFilter).slice(0, 120);
  }, [events, eventFilter]);

  const handleExportEvents = () => {
    if (events.length === 0) {
      toast.info("Nenhum evento para exportar neste período.");
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `portfolio-events-${period}-${stamp}.csv`,
      ["created_at", "session_id", "event_type", "page", "target", "metadata"],
      events.map((e) => [
        e.created_at,
        e.session_id,
        e.event_type,
        e.page,
        e.target ?? "",
        e.metadata ? JSON.stringify(e.metadata) : "",
      ])
    );
    toast.success(`${events.length} eventos exportados em CSV.`);
  };

  const handleExportChats = () => {
    if (messages.length === 0) {
      toast.info("Nenhuma conversa para exportar neste período.");
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `portfolio-chat-messages-${period}-${stamp}.csv`,
      ["created_at", "session_id", "sender", "message", "metadata"],
      messages.map((m) => [
        m.created_at,
        m.session_id,
        m.sender,
        m.message,
        m.metadata ? JSON.stringify(m.metadata) : "",
      ])
    );
    toast.success(`${messages.length} mensagens exportadas em CSV.`);
  };

  // Loading state
  if (authLoading || checkingRole) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] text-[#12141A] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-[#565B63]">
          <RefreshCw className="h-4 w-4 animate-spin text-[#3A5A78]" />
          Verificando acesso...
        </div>
      </div>
    );
  }

  // Unauthenticated -> Login gate
  if (!user) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] text-[#12141A] flex items-center justify-center px-6 py-12 font-['IBM_Plex_Sans',sans-serif]">
        <div className="w-full max-w-sm">
          <a
            href="/"
            className="inline-flex items-center gap-2 text-sm text-[#565B63] hover:text-[#3A5A78] mb-8 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao portfólio
          </a>

          <div className="bg-white border border-[#D9DBD3] rounded-sm p-8 shadow-sm">
            <div className="flex items-center gap-2.5 mb-2">
              <div className="p-2 rounded-sm bg-[#DCE6EC] text-[#3A5A78]">
                <Lock className="h-4 w-4" />
              </div>
              <h1 className="font-['Fraunces',Georgia,serif] text-xl font-medium text-[#12141A]">
                Painel Privado
              </h1>
            </div>
            <p className="text-sm text-[#565B63] mb-6">
              Acesso restrito ao administrador para consulta de métricas e conversas da IA.
            </p>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#565B63] mb-1.5">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-sm bg-[#F6F7F5] border border-[#D9DBD3] text-[#12141A] focus:outline-none focus:ring-2 focus:ring-[#3A5A78]/30 focus:border-[#3A5A78]"
                  placeholder="seu@email.com"
                  autoComplete="email"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#565B63] mb-1.5">
                  Senha
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-sm bg-[#F6F7F5] border border-[#D9DBD3] text-[#12141A] focus:outline-none focus:ring-2 focus:ring-[#3A5A78]/30 focus:border-[#3A5A78]"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>

              {loginError && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-sm px-3 py-2">
                  {loginError}
                </p>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full bg-[#12141A] hover:bg-[#3A5A78] text-[#F6F7F5] py-2.5 rounded-sm text-sm font-medium transition-colors disabled:opacity-50"
              >
                {loginLoading ? "Entrando..." : "Entrar no painel"}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated but not admin
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F6F7F5] text-[#12141A] flex items-center justify-center px-6 py-12 font-['IBM_Plex_Sans',sans-serif]">
        <div className="w-full max-w-md bg-white border border-[#D9DBD3] rounded-sm p-8 shadow-sm">
          <div className="flex items-center gap-2.5 mb-3 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
            <h1 className="font-['Fraunces',Georgia,serif] text-xl font-medium text-[#12141A]">
              Acesso restrito
            </h1>
          </div>
          <p className="text-sm text-[#565B63] mb-4">
            A conta <strong>{user.email}</strong> está autenticada, mas não possui permissão de
            administrador em <code className="bg-[#EDEFEA] px-1.5 py-0.5 rounded text-xs">public.user_roles</code>.
          </p>
          <p className="text-xs text-[#565B63] bg-[#EDEFEA] border border-[#D9DBD3] rounded-sm p-3 mb-6">
            Para liberar acesso, adicione seu usuário com <code>role = 'admin'</code> na tabela{" "}
            <code>public.user_roles</code> pelo painel do Lovable Cloud.
          </p>
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-[#D9DBD3] rounded-sm text-[#12141A] hover:border-[#3A5A78]"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar ao portfólio
            </a>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-[#12141A] text-[#F6F7F5] rounded-sm hover:bg-[#3A5A78]"
            >
              <LogOut className="h-4 w-4" />
              Sair
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Admin Dashboard
  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#12141A] font-['IBM_Plex_Sans',sans-serif]">
      {/* Sticky header */}
      <header className="sticky top-0 z-20 bg-[#F6F7F5]/95 backdrop-blur border-b border-[#D9DBD3]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <a
              href="/"
              className="font-['Fraunces',Georgia,serif] font-semibold text-base text-[#12141A] hover:text-[#3A5A78] shrink-0"
            >
              Thalgy Lino
            </a>
            <span className="text-[#D9DBD3]">|</span>
            <span className="text-sm text-[#3A5A78] font-medium truncate">
              Painel de Métricas
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-xs text-[#565B63] mr-1">{user.email}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#D9DBD3] bg-white rounded-sm hover:border-[#3A5A78] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#12141A] text-[#12141A] rounded-sm hover:bg-[#12141A] hover:text-[#F6F7F5] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Title & period selector */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#3A5A78] mb-1">
              Analytics Privado · Lovable Cloud
            </p>
            <h1 className="font-['Fraunces',Georgia,serif] text-2xl sm:text-3xl font-medium text-[#12141A]">
              Desempenho do Portfólio
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`px-3 py-1.5 text-xs rounded-sm border transition-colors ${
                  period === opt.key
                    ? "bg-[#12141A] text-[#F6F7F5] border-[#12141A]"
                    : "bg-[#EDEFEA] text-[#565B63] border-[#D9DBD3] hover:border-[#3A5A78] hover:text-[#12141A]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {dataError && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-sm px-4 py-3 text-sm">
            Erro ao carregar dados: {dataError}
          </div>
        )}

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#EDEFEA] border border-[#D9DBD3] rounded-sm p-5">
            <div className="flex items-center justify-between text-xs text-[#565B63] mb-2">
              <span>Sessões únicas</span>
              <Users className="h-4 w-4 text-[#3A5A78]" />
            </div>
            <div className="font-['Fraunces',Georgia,serif] text-3xl font-semibold text-[#12141A]">
              {metrics.uniqueSessions}
            </div>
            <p className="text-xs text-[#565B63] mt-1">
              {metrics.chatSessions} abriram o chat
            </p>
          </div>

          <div className="bg-[#EDEFEA] border border-[#D9DBD3] rounded-sm p-5">
            <div className="flex items-center justify-between text-xs text-[#565B63] mb-2">
              <span>Visualizações</span>
              <Eye className="h-4 w-4 text-[#3A5A78]" />
            </div>
            <div className="font-['Fraunces',Georgia,serif] text-3xl font-semibold text-[#12141A]">
              {metrics.pageViews}
            </div>
            <p className="text-xs text-[#565B63] mt-1">
              {metrics.pagesChart.length} páginas distintas
            </p>
          </div>

          <div className="bg-[#EDEFEA] border border-[#D9DBD3] rounded-sm p-5">
            <div className="flex items-center justify-between text-xs text-[#565B63] mb-2">
              <span>Cliques &amp; interações</span>
              <MousePointerClick className="h-4 w-4 text-[#3A5A78]" />
            </div>
            <div className="font-['Fraunces',Georgia,serif] text-3xl font-semibold text-[#12141A]">
              {metrics.interactions}
            </div>
            <p className="text-xs text-[#565B63] mt-1">
              cliques, abas e certificados
            </p>
          </div>

          <div className="bg-[#EDEFEA] border border-[#D9DBD3] rounded-sm p-5">
            <div className="flex items-center justify-between text-xs text-[#565B63] mb-2">
              <span>Perguntas para a IA</span>
              <MessageSquare className="h-4 w-4 text-[#3A5A78]" />
            </div>
            <div className="font-['Fraunces',Georgia,serif] text-3xl font-semibold text-[#12141A]">
              {metrics.userQuestions}
            </div>
            <p className="text-xs text-[#565B63] mt-1">
              {messages.length} mensagens totais
            </p>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#D9DBD3] rounded-sm p-6">
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="font-['Fraunces',Georgia,serif] text-lg font-medium text-[#12141A]">
                Páginas &amp; cases mais vistos
              </h2>
              <span className="text-xs text-[#565B63]">page_view</span>
            </div>
            {metrics.pagesChart.length === 0 ? (
              <p className="text-sm text-[#565B63] py-16 text-center">
                Nenhuma visualização registrada neste período ainda.
              </p>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.pagesChart}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#565B63" }} />
                    <YAxis
                      type="category"
                      dataKey="page"
                      width={145}
                      tick={{ fontSize: 11, fill: "#12141A" }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FFFFFF",
                        border: "1px solid #D9DBD3",
                        borderRadius: "2px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="views" name="Visualizações" fill="#3A5A78" radius={[0, 2, 2, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#D9DBD3] rounded-sm p-6">
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="font-['Fraunces',Georgia,serif] text-lg font-medium text-[#12141A]">
                Profundidade de scroll
              </h2>
              <span className="text-xs text-[#565B63]">sessões únicas</span>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.scrollChart} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#12141A" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#565B63" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #D9DBD3",
                      borderRadius: "2px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="sessoes" name="Sessões que chegaram" fill="#12141A" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Origem dos acessos */}
        <div className="bg-white border border-[#D9DBD3] rounded-sm p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="font-['Fraunces',Georgia,serif] text-lg font-medium text-[#12141A]">
                Origem dos acessos (Referrer &amp; UTM)
              </h2>
              <p className="text-xs text-[#565B63] mt-0.5">
                Dica: use links com <code className="bg-[#EDEFEA] px-1 rounded">?utm_source=linkedin</code>,{" "}
                <code className="bg-[#EDEFEA] px-1 rounded">?utm_source=curriculo</code> ou{" "}
                <code className="bg-[#EDEFEA] px-1 rounded">?utm_source=whatsapp</code> para rastrear cada canal com precisão.
              </p>
            </div>
            {(metrics.desktopSessions > 0 || metrics.mobileSessions > 0) && (
              <span className="text-xs text-[#565B63]">
                Desktop: <strong className="text-[#12141A]">{metrics.desktopSessions}</strong> · Mobile:{" "}
                <strong className="text-[#12141A]">{metrics.mobileSessions}</strong>
              </span>
            )}
          </div>
          {metrics.originsChart.length === 0 ? (
            <p className="text-sm text-[#565B63] py-10 text-center">
              Nenhuma origem registrada neste período ainda.
            </p>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={metrics.originsChart}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#565B63" }} />
                  <YAxis
                    type="category"
                    dataKey="source"
                    width={165}
                    tick={{ fontSize: 11, fill: "#12141A" }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid #D9DBD3",
                      borderRadius: "2px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="sessoes" name="Sessões" fill="#3A5A78" radius={[0, 2, 2, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#D9DBD3] pb-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("events")}
                className={`px-4 py-2 text-sm rounded-sm border transition-colors ${
                  activeTab === "events"
                    ? "bg-[#12141A] text-[#F6F7F5] border-[#12141A]"
                    : "bg-[#EDEFEA] text-[#565B63] border-[#D9DBD3] hover:text-[#12141A]"
                }`}
              >
                Eventos &amp; Cliques ({events.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("chats")}
                className={`px-4 py-2 text-sm rounded-sm border transition-colors ${
                  activeTab === "chats"
                    ? "bg-[#12141A] text-[#F6F7F5] border-[#12141A]"
                    : "bg-[#EDEFEA] text-[#565B63] border-[#D9DBD3] hover:text-[#12141A]"
                }`}
              >
                Conversas da IA ({groupedChats.length})
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportEvents}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white border border-[#D9DBD3] rounded-sm hover:border-[#3A5A78]"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar Eventos CSV
              </button>
              <button
                type="button"
                onClick={handleExportChats}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white border border-[#D9DBD3] rounded-sm hover:border-[#3A5A78]"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar Conversas CSV
              </button>
            </div>
          </div>

          {activeTab === "events" ? (
            <div className="space-y-6">
              {/* Top clicked targets */}
              <div className="bg-white border border-[#D9DBD3] rounded-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#D9DBD3] bg-[#EDEFEA]/60">
                  <h3 className="font-['Fraunces',Georgia,serif] text-base font-medium text-[#12141A]">
                    Principais cliques, abas e certificados
                  </h3>
                </div>
                {metrics.topTargets.length === 0 ? (
                  <p className="text-sm text-[#565B63] p-6 text-center">
                    Nenhuma interação registrada neste período.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs uppercase tracking-wider text-[#565B63] border-b border-[#D9DBD3] bg-[#F6F7F5]">
                        <tr>
                          <th className="text-left py-2.5 px-4 font-medium">Tipo</th>
                          <th className="text-left py-2.5 px-4 font-medium">Destino</th>
                          <th className="text-left py-2.5 px-4 font-medium">Página</th>
                          <th className="text-right py-2.5 px-4 font-medium">Cliques</th>
                          <th className="text-right py-2.5 px-4 font-medium">Sessões</th>
                        </tr>
                      </thead>
                      <tbody>
                        {metrics.topTargets.map((item, idx) => (
                          <tr key={`${item.event_type}-${item.page}-${item.target}-${idx}`} className="border-b border-[#EDEFEA] last:border-0">
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className="inline-block text-xs px-2 py-0.5 rounded-sm bg-[#DCE6EC] text-[#3A5A78]">
                                {EVENT_TYPE_LABELS[item.event_type] ?? item.event_type}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-[#12141A] max-w-xs truncate" title={item.target}>
                              {item.target}
                            </td>
                            <td className="py-2.5 px-4 text-[#565B63] whitespace-nowrap">
                              {formatPageLabel(item.page)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-medium tabular-nums">{item.count}</td>
                            <td className="py-2.5 px-4 text-right text-[#565B63] tabular-nums">{item.uniqueSessions}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Recent events log */}
              <div className="bg-white border border-[#D9DBD3] rounded-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#D9DBD3] bg-[#EDEFEA]/60 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-['Fraunces',Georgia,serif] text-base font-medium text-[#12141A]">
                    Eventos recentes
                  </h3>
                  <select
                    value={eventFilter}
                    onChange={(e) => setEventFilter(e.target.value)}
                    className="text-xs px-2.5 py-1.5 bg-white border border-[#D9DBD3] rounded-sm text-[#12141A]"
                  >
                    <option value="all">Todos os tipos</option>
                    <option value="page_view">Visualizações</option>
                    <option value="click">Cliques</option>
                    <option value="tab_change">Troca de abas</option>
                    <option value="cert_open">Certificados</option>
                    <option value="scroll_depth">Scroll</option>
                  </select>
                </div>
                {filteredEvents.length === 0 ? (
                  <p className="text-sm text-[#565B63] p-6 text-center">
                    Nenhum evento encontrado para o filtro selecionado.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs uppercase tracking-wider text-[#565B63] border-b border-[#D9DBD3] bg-[#F6F7F5]">
                        <tr>
                          <th className="text-left py-2.5 px-4 font-medium">Data</th>
                          <th className="text-left py-2.5 px-4 font-medium">Tipo</th>
                          <th className="text-left py-2.5 px-4 font-medium">Página</th>
                          <th className="text-left py-2.5 px-4 font-medium">Origem</th>
                          <th className="text-left py-2.5 px-4 font-medium">Alvo / Detalhe</th>
                          <th className="text-left py-2.5 px-4 font-medium">Sessão</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEvents.map((ev) => {
                          const meta = getMetadataObject(ev.metadata);
                          const detail =
                            ev.event_type === "scroll_depth" && meta.depth != null
                              ? `${meta.depth}%`
                              : ev.target || "—";
                          return (
                            <tr key={ev.id} className="border-b border-[#EDEFEA] last:border-0">
                              <td className="py-2 px-4 text-xs text-[#565B63] whitespace-nowrap">
                                {formatDateTime(ev.created_at)}
                              </td>
                              <td className="py-2 px-4 whitespace-nowrap">
                                <span className="text-xs text-[#3A5A78]">
                                  {EVENT_TYPE_LABELS[ev.event_type] ?? ev.event_type}
                                </span>
                              </td>
                              <td className="py-2 px-4 text-xs text-[#12141A] whitespace-nowrap">
                                {formatPageLabel(ev.page)}
                              </td>
                              <td className="py-2 px-4 text-xs text-[#565B63] whitespace-nowrap">
                                {typeof meta.source === "string" ? meta.source : "—"}
                              </td>
                              <td className="py-2 px-4 text-xs text-[#565B63] max-w-xs truncate" title={detail}>
                                {detail}
                              </td>
                              <td className="py-2 px-4 text-xs font-mono text-[#565B63] whitespace-nowrap">
                                {ev.session_id.slice(0, 8)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search className="h-4 w-4 text-[#565B63] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Buscar pergunta, resposta ou sessão..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D9DBD3] rounded-sm focus:outline-none focus:ring-2 focus:ring-[#3A5A78]/30 focus:border-[#3A5A78]"
                />
              </div>

              {groupedChats.length === 0 ? (
                <div className="bg-white border border-[#D9DBD3] rounded-sm p-10 text-center text-sm text-[#565B63]">
                  Nenhuma conversa registrada com a IA neste período.
                </div>
              ) : (
                <div className="space-y-4">
                  {groupedChats.map((group) => (
                    <div
                      key={group.sessionId}
                      className="bg-white border border-[#D9DBD3] rounded-sm overflow-hidden"
                    >
                      <div className="px-5 py-3 bg-[#EDEFEA]/60 border-b border-[#D9DBD3] flex flex-wrap items-center justify-between gap-2 text-xs text-[#565B63]">
                        <div>
                          <span className="font-mono text-[#12141A] mr-2">
                            Sessão {group.sessionId.slice(0, 8)}
                          </span>
                          <span>{formatDateTime(group.lastAt)}</span>
                          {group.referrer && (
                            <span className="ml-2">· Origem: {group.referrer}</span>
                          )}
                        </div>
                        <span>{group.messages.length} mensagens</span>
                      </div>

                      <div className="p-5 space-y-3">
                        {group.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-sm p-3 text-sm ${
                              m.sender === "user"
                                ? "bg-[#DCE6EC]/60 border border-[#DCE6EC] text-[#12141A]"
                                : "bg-[#F6F7F5] border border-[#D9DBD3] text-[#565B63]"
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider mb-1 opacity-75">
                              <span>{m.sender === "user" ? "Visitante" : "IA do Portfólio"}</span>
                              <span>{formatDateTime(m.created_at)}</span>
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default Admin;
