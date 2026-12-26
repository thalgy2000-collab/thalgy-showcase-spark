import { supabase } from "@/integrations/supabase/client";
import { getSessionId } from "@/utils/session";

const ORIGIN_STORAGE_KEY = "portfolio_origin_v1";

interface TrafficOrigin {
  source: string;
  referrer?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  device: "mobile" | "desktop";
}

function normalizeHostLabel(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (h.includes("linkedin.") || h === "lnkd.in") return "LinkedIn";
  if (h.includes("google.")) return "Google";
  if (h.includes("github.")) return "GitHub";
  if (h.includes("instagram.") || h === "l.instagram.com") return "Instagram";
  if (h.includes("whatsapp.") || h === "wa.me") return "WhatsApp";
  if (h.includes("t.co") || h.includes("twitter.") || h === "x.com") return "X / Twitter";
  if (h.includes("bing.")) return "Bing";
  if (h.includes("gupy.") || h.includes("kenoby.") || h.includes("inhire.") || h.includes("solides.")) {
    return `Recrutamento (${h})`;
  }
  return h;
}

function resolveTrafficOrigin(): TrafficOrigin {
  const device: "mobile" | "desktop" = window.innerWidth < 768 ? "mobile" : "desktop";
  const params = new URLSearchParams(window.location.search);
  const utm_source = params.get("utm_source")?.trim().slice(0, 80) || undefined;
  const utm_medium = params.get("utm_medium")?.trim().slice(0, 80) || undefined;
  const utm_campaign = params.get("utm_campaign")?.trim().slice(0, 80) || undefined;

  let externalReferrerHost: string | undefined;
  if (document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      if (refUrl.host && refUrl.host !== window.location.host) {
        externalReferrerHost = refUrl.host.slice(0, 120);
      }
    } catch {
      // ignore malformed referrer
    }
  }

  // Persist first-touch external origin across pages in the same session
  let stored: Partial<TrafficOrigin> | null = null;
  try {
    const raw = sessionStorage.getItem(ORIGIN_STORAGE_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch {
    // ignore storage errors
  }

  let origin: TrafficOrigin;
  if (utm_source) {
    origin = {
      source: utm_source,
      ...(externalReferrerHost ? { referrer: externalReferrerHost } : {}),
      utm_source,
      ...(utm_medium ? { utm_medium } : {}),
      ...(utm_campaign ? { utm_campaign } : {}),
      device,
    };
  } else if (externalReferrerHost) {
    origin = {
      source: normalizeHostLabel(externalReferrerHost),
      referrer: externalReferrerHost,
      device,
    };
  } else if (stored?.source) {
    origin = {
      source: stored.source,
      ...(stored.referrer ? { referrer: stored.referrer } : {}),
      ...(stored.utm_source ? { utm_source: stored.utm_source } : {}),
      ...(stored.utm_medium ? { utm_medium: stored.utm_medium } : {}),
      ...(stored.utm_campaign ? { utm_campaign: stored.utm_campaign } : {}),
      device,
    };
  } else {
    origin = { source: "Acesso direto", device };
  }

  try {
    sessionStorage.setItem(ORIGIN_STORAGE_KEY, JSON.stringify(origin));
  } catch {
    // ignore storage errors
  }

  return origin;
}

let started = false;
export function startPortfolioEvents() {
  if (started) return;
  started = true;
  const sessionId = getSessionId();
  const page = window.location.pathname;
  const origin = resolveTrafficOrigin();

  const send = async (
    event_type: string,
    target: string | null = null,
    metadata: Record<string, string | number> = {}
  ) => {
    const { error } = await supabase
      .from("portfolio_events")
      .insert({ session_id: sessionId, event_type, page, target, metadata });
    if (error) console.warn("Não foi possível registrar o evento do portfólio.");
  };

  const pageViewMeta: Record<string, string | number> = {
    source: origin.source,
    device: origin.device,
  };
  if (origin.referrer) pageViewMeta.referrer = origin.referrer;
  if (origin.utm_source) pageViewMeta.utm_source = origin.utm_source;
  if (origin.utm_medium) pageViewMeta.utm_medium = origin.utm_medium;
  if (origin.utm_campaign) pageViewMeta.utm_campaign = origin.utm_campaign;

  void send("page_view", null, pageViewMeta);

  document.addEventListener("click", (event) => {
    const control =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("a, button, [data-tab], [data-cert]")
        : null;
    if (!control || control.closest("#chat-widget-root")) return;
    const target = (
      control.dataset.cert ||
      control.dataset.tab ||
      control.id ||
      control.textContent?.trim() ||
      control.tagName
    ).slice(0, 256);
    void send(
      control.dataset.cert ? "cert_open" : control.dataset.tab ? "tab_change" : "click",
      target,
      { source: origin.source, device: origin.device }
    );
  });

  const recorded = new Set<number>();
  document.addEventListener(
    "scroll",
    () => {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      if (height <= 0) return;
      const depth = Math.min(100, Math.round((window.scrollY / height) * 100));
      for (const threshold of [25, 50, 75, 100]) {
        if (depth >= threshold && !recorded.has(threshold)) {
          recorded.add(threshold);
          void send("scroll_depth", null, { depth: threshold, source: origin.source });
        }
      }
    },
    { passive: true }
  );
}
