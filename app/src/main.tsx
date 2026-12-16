import "./polyfills";
import { getLang, setLang } from "./lib/i18n";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { Diag } from "./components/Diag";
import "./styles.css";

setLang(getLang());

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {new URLSearchParams(window.location.search).has("diag") ? <Diag /> : <App />}
  </React.StrictMode>,
);
