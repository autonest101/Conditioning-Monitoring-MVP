import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { DOCUMENT_TITLE } from "./config/branding";

document.documentElement.classList.add("dark");
document.title = DOCUMENT_TITLE;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
