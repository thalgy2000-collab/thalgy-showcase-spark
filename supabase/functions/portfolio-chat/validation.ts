import { z } from "npm:zod@3.25.76";

export const ChatBody = z.object({
  sessionId: z.string().uuid(),
  page: z.string().min(1).max(512).startsWith("/"),
  messages: z.array(z.object({ sender: z.enum(["user", "ai"]), text: z.string().trim().min(1).max(6000) }).strict()).min(1).max(10),
}).strict().refine(body => body.messages.at(-1)?.sender === "user", "A última mensagem deve ser uma pergunta.")
.refine(body => body.messages.reduce((size, message) => size + message.text.length, 0) <= 20000, "Conversa muito longa.");

export function allowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return origin === "http://localhost:8080" || origin === "https://thalgy-showcase-spark.lovable.app" ||
      (url.protocol === "https:" && /^id-preview--a7e203e0-dd2b-4812-8816-b2de11f6c89a(?:--[^.]+)?\.lovable\.app$/.test(url.hostname));
  } catch { return false; }
}
