import { createClient } from "npm:@supabase/supabase-js@2.98.0";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { streamResponse, GatewayError } from "npm:@lovable.dev/ai-gateway@0.4.1";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { SYSTEM_INSTRUCTION } from "./knowledge.ts";
import { ChatBody, allowedOrigin } from "./validation.ts";
import { filteredReply } from "./recovery.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async req => {
  if (!allowedOrigin(req.headers.get("origin"))) return json({ error: "Origem não autorizada." }, 403);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 30000) return json({ error: "Conversa muito longa." }, 400);
    const parsed = ChatBody.safeParse(JSON.parse(raw));
    if (!parsed.success) return json({ error: "Envie uma pergunta válida com até 6.000 caracteres." }, 400);
    const { sessionId, page, messages } = parsed.data;
    // This is an intentionally public visitor endpoint. Always use the anon
    // database role; it can insert, never read conversations or authorize admins.
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
    const question = messages[messages.length - 1].text;
    const { error: questionError } = await db.from("chat_messages").insert({ session_id: sessionId, sender: "user", message: question, metadata: { page, source: "portfolio-chat" } });
    if (questionError) return json({ error: "Não foi possível salvar sua pergunta. Tente mais tarde." }, 503);
    let reply = "";
    let completed = false;
    try {
      const stream = await streamResponse({
        model: "openai/gpt-6.1-sol",
        instructions: SYSTEM_INSTRUCTION,
        input: messages.map(message => ({ role: message.sender === "user" ? "user" : "assistant", content: message.text })),
        reasoning: { effort: "low" },
        max_output_tokens: 800,
      });
      for await (const event of stream) {
        if (event.type === "response.completed") {
          completed = event.response.status === "completed";
          reply = event.response.output.flatMap(item => item.type === "message" ? item.content.map(part => part.type === "output_text" ? part.text : part.type === "refusal" ? part.refusal : "") : []).join("");
        }
      }
    } catch (error) {
      const refusal = filteredReply(error);
      if (!refusal) throw error;
      reply = refusal;
      completed = true;
    }
    if (!completed || !reply.trim()) return json({ error: "A IA não concluiu a resposta. Tente mais tarde." }, 502);
    const { error: replyError } = await db.from("chat_messages").insert({ session_id: sessionId, sender: "ai", message: reply, metadata: { page, source: "portfolio-chat", model: "openai/gpt-6.1-sol" } });
    if (replyError) return json({ error: "Não foi possível salvar a resposta. Tente mais tarde." }, 503);
    return json({ reply, saved: true });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Pedido inválido." }, 400);
    if (error instanceof GatewayError) {
      console.error("portfolio-chat gateway failure", { code: error.code, status: error.httpStatus, ids: error.ids });
      if (error.httpStatus === 429) return json({ error: "A IA está ocupada. Aguarde e tente novamente." }, 429);
      if (error.httpStatus === 402) return json({ error: "O chat está temporariamente indisponível por limite de uso." }, 402);
    } else console.error("portfolio-chat application failure");
    return json({ error: "Não foi possível concluir a resposta. Tente mais tarde." }, 502);
  }
});
