import { supabase } from "../integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../integrations/supabase/types";

// Optional legacy tracking table: keep its contract local when it is not
// provisioned in the generated schema. Missing-table errors remain nonfatal.
type ChatTrackingDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      chat_messages: {
        Row: { id: string; session_id: string; sender: string; message: string; metadata: Json; created_at: string };
        Insert: { session_id: string; sender: string; message: string; metadata: Json; created_at: string };
        Update: { message?: string; metadata?: Json };
        Relationships: [];
      };
    };
  };
};
const chatTrackingClient = supabase as SupabaseClient<ChatTrackingDatabase>;

export interface LogChatMessageParams {
  sessionId: string;
  sender: "user" | "ai";
  message: string;
  metadata?: Record<string, any>;
}

/**
 * Registra cada mensagem enviada (pelo usuário ou pela IA) no Supabase.
 * Executa em segundo plano com tratamento de erros resiliente para não travar a conversa.
 */
export const trackChatMessage = async ({
  sessionId,
  sender,
  message,
  metadata = {},
}: LogChatMessageParams): Promise<void> => {
  try {
    const { error } = await chatTrackingClient.from("chat_messages").insert({
      session_id: sessionId,
      sender,
      message,
      metadata: {
        ...metadata,
        url: window.location.href,
        referrer: document.referrer || null,
        user_agent: navigator.userAgent,
        logged_at: new Date().toISOString(),
      },
      created_at: new Date().toISOString(),
    });

    if (error) {
      console.warn("[chatTracker] Erro ao salvar mensagem no Supabase:", error.message);
    }
  } catch (err: any) {
    console.warn("[chatTracker] Falha na requisição para o Supabase:", err?.message || err);
  }
};
