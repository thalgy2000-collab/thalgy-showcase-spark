import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { OperationFailedError, RequestRejectedError } from "npm:@lovable.dev/ai-gateway@0.4.1";
import { filteredReply } from "./recovery.ts";

Deno.test("filtered responses and blocked prompts receive a safe refusal", () => {
  for (const ErrorType of [OperationFailedError, RequestRejectedError]) {
    const reply = filteredReply(new ErrorType("Blocked", { remote: { code: "content_filter" } }));
    assertStringIncludes(reply!, "Não posso atender");
    assertStringIncludes(reply!, "LinkedIn");
  }
});

Deno.test("ordinary generation failures are not disguised as successful refusals", () => {
  assertEquals(filteredReply(new OperationFailedError("Failed", { httpStatus: 200 })), null);
  assertEquals(filteredReply(new Error("content_filter")), null);
});