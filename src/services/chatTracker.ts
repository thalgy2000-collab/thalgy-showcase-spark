import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export interface LogChatMessageParams {
  sessionId: string;
  sender: "user" | "ai";
  message: string;
  metadata?: Record<string, Json>;
}

// For standalone tracking callers. The widget records both messages on the server.
export const trackChatMessage = async ({ sessionId, sender, message, metadata = {} }: LogChatMessageParams): Promise<void> => {
  const { error } = await supabase.from("chat_messages").insert({
    session_id: sessionId, sender, message,
    metadata: { ...metadata, page: window.location.pathname },
  });
  if (error) throw new Error("Não foi possível salvar a mensagem.");
};
