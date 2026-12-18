import "./polyfills";
import { getLang, setLang } from "./lib/i18n";
import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/oxanium";
import "@fontsource-variable/space-grotesk";
import "@fontsource/exo-2/latin-900-italic.css";
import "./styles.css";
import App from "./App";
import "./styles/shell.css";
import "./styles/arenaplus.css";

setLang(getLang());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
