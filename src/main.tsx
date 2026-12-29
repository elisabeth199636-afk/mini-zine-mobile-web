import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./mobile.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Safari resizes its visual viewport independently of the layout viewport.
function syncViewport() {
  const viewport = window.visualViewport;
  if (!viewport || viewport.scale !== 1) return;
  document.documentElement.style.setProperty("--visible-height", viewport.height + "px");
  document.documentElement.style.setProperty("--visible-top", viewport.offsetTop + "px");
}
syncViewport();
window.visualViewport?.addEventListener("resize", syncViewport);
window.visualViewport?.addEventListener("scroll", syncViewport);
