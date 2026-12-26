import { assert, assertEquals } from "jsr:@std/assert@1";
import { ChatBody, allowedOrigin } from "./validation.ts";

Deno.test("ChatBody accepts a valid visitor question", () => {
  const result = ChatBody.safeParse({
    sessionId: crypto.randomUUID(),
    page: "/",
    messages: [{ sender: "user", text: "Quais projetos o Thalgy desenvolveu?" }],
  });
  assert(result.success);
});

Deno.test("ChatBody requires the final message to be a user question", () => {
  const result = ChatBody.safeParse({
    sessionId: crypto.randomUUID(),
    page: "/",
    messages: [
      { sender: "user", text: "Conte sobre o Prodify." },
      { sender: "ai", text: "Resposta anterior." },
    ],
  });
  assert(!result.success);
});

Deno.test("allowedOrigin accepts only the portfolio and its previews", () => {
  assert(allowedOrigin("http://localhost:8080"));
  assert(allowedOrigin("https://thalgy-showcase-spark.lovable.app"));
  assert(allowedOrigin("https://id-preview--a7e203e0-dd2b-4812-8816-b2de11f6c89a--teste.lovable.app"));
  assertEquals(allowedOrigin("https://example.com"), false);
  assertEquals(allowedOrigin(null), false);
});
