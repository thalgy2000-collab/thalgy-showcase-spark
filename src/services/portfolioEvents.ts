import { supabase } from "@/integrations/supabase/client";
import { getSessionId } from "@/utils/session";

let started = false;
export function startPortfolioEvents() {
  if (started) return;
  started = true;
  const sessionId = getSessionId();
  const page = window.location.pathname;
  const send = async (event_type: string, target: string | null = null, metadata: Record<string, string | number> = {}) => {
    const { error } = await supabase.from("portfolio_events").insert({ session_id: sessionId, event_type, page, target, metadata });
    if (error) console.warn("Não foi possível registrar o evento do portfólio.");
  };
  void send("page_view");
  document.addEventListener("click", event => {
    const control = event.target instanceof Element ? event.target.closest<HTMLElement>("a, button, [data-tab], [data-cert]") : null;
    if (!control || control.closest("#chat-widget-root")) return;
    const target = (control.dataset.cert || control.dataset.tab || control.id || control.textContent?.trim() || control.tagName).slice(0, 256);
    void send(control.dataset.cert ? "cert_open" : control.dataset.tab ? "tab_change" : "click", target);
  });
  const recorded = new Set<number>();
  document.addEventListener("scroll", () => {
    const height = document.documentElement.scrollHeight - window.innerHeight;
    if (height <= 0) return;
    const depth = Math.min(100, Math.round(window.scrollY / height * 100));
    for (const threshold of [25, 50, 75, 100]) {
      if (depth >= threshold && !recorded.has(threshold)) { recorded.add(threshold); void send("scroll_depth", null, { depth: threshold }); }
    }
  }, { passive: true });
}
