import { useState, useRef } from "react";
import { getSessionId } from "../utils/session";
import { sendPortfolioChatMessage } from "../services/portfolioChat";
import { toast } from "sonner";


export interface Message {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: number;
}

export const useChat = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string>("");

  const inFlight = useRef(false);

  const toggleChat = () => setIsOpen((prev) => !prev);

  const sendMessage = async (text: string) => {
    if (!text.trim() || inFlight.current) return;
    inFlight.current = true;

    const currentSessionId = sessionId || getSessionId();
    if (!sessionId) setSessionId(currentSessionId);

    const newUserMessage: Message = {
      id: crypto.randomUUID(),
      sender: "user",
      text: text.trim(),
      timestamp: Date.now(),
    };

    const updatedMessages = [...messages, newUserMessage];
    setMessages(updatedMessages);
    setIsLoading(true);

    try {
      const outputText = await sendPortfolioChatMessage(updatedMessages, currentSessionId);

      const newAiMessage: Message = {
        id: crypto.randomUUID(),
        sender: "ai",
        text: outputText,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, newAiMessage]);

    } catch (error: any) {
      const errorMsg =
        error?.message || "Não foi possível concluir a conversa.";
      toast.error(errorMsg, {
        action: {
          label: "Tentar novamente",
          onClick: () => sendMessage(text),
        },
      });

    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  };

  return {
    isOpen,
    toggleChat,
    messages,
    sendMessage,
    isLoading,
  };
};
