import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ToastProvider } from "./contexts/ToastContext";
import { WorkspaceProvider } from "./contexts/WorkspaceContext";
// Handwriting fonts for typed signatures, bundled so they work offline.
import "@fontsource/caveat/400.css";
import "@fontsource/dancing-script/400.css";
import "@fontsource/pacifico/400.css";
import "@fontsource/sacramento/400.css";
import "./styles/theme.css";
import "./styles/pdf.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <WorkspaceProvider>
          <HashRouter>
            <App />
          </HashRouter>
        </WorkspaceProvider>
      </ToastProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
