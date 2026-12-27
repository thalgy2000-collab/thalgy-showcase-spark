import { GatewayError } from "npm:@lovable.dev/ai-gateway@0.4.1";

// Never expose filtered output or replay inference after a safety stop.
export function filteredReply(error: unknown): string | null {
  return error instanceof GatewayError && error.remote?.code === "content_filter"
    ? "Não posso atender a esse pedido. Posso ajudar com o perfil profissional e os projetos do Thalgy. Para contato, utilize o LinkedIn: https://www.linkedin.com/in/thalgy-lino-438445196/"
    : null;
}