import React from "react";
import ReactDOM from "react-dom/client";
import "./lib/oldNames";
import App from "./APP";
import "./index.css";
import "./lib/theme";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Asch dashboard root element was not found.");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
