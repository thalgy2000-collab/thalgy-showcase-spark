import { supabase } from "@/integrations/supabase/client";
import type { Message } from "@/hooks/useChat";

export async function sendPortfolioChatMessage(messages: Message[], sessionId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("portfolio-chat", {
    body: { sessionId, page: window.location.pathname, messages: messages.slice(-10).map(({ sender, text }) => ({ sender, text })) },
  });
  if (error) {
    let message = "Não foi possível concluir a resposta. Tente novamente mais tarde.";
    if (error.context instanceof Response) {
      const detail = await error.context.json().catch(() => null);
      if (typeof detail?.error === "string") message = detail.error;
    }
    throw new Error(message);
  }
  if (!data?.reply || data.saved !== true) throw new Error("Não foi possível confirmar o salvamento da conversa.");
  return data.reply;
}
