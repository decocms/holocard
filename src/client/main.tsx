import React from "react";
import { createRoot } from "react-dom/client";
import { AZULEJO_SCRIPT, AZULEJO_STYLES, fontFaces } from "@/core/azulejo";
import { CARD_STYLES } from "@/core/card-styles";
import App from "./App";
import "./styles.css";

const cardStyles = document.createElement("style");
cardStyles.dataset.holocard = "core";
cardStyles.textContent = fontFaces() + CARD_STYLES + AZULEJO_STYLES;
document.head.appendChild(cardStyles);

// The published page carries this same script: the words fit here as they will fit there.
const cardScript = document.createElement("script");
cardScript.textContent = AZULEJO_SCRIPT;
document.head.appendChild(cardScript);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
