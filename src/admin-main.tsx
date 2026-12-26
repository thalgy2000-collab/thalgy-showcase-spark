import { createRoot } from "react-dom/client";
import { Toaster } from "@/components/ui/sonner";
import Admin from "./pages/Admin";
import "./index.css";

const container = document.getElementById("admin-root");
if (container) {
  createRoot(container).render(
    <>
      <Toaster />
      <Admin />
    </>
  );
}
