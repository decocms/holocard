import React from "react";
import { createRoot } from "react-dom/client";
import { fontFaces } from "@/core/azulejo";
import Hibrido from "./Hibrido";
import "./hibrido.css";

const fonts = document.createElement("style");
fonts.textContent = fontFaces();
document.head.appendChild(fonts);

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Hibrido />
  </React.StrictMode>,
);
