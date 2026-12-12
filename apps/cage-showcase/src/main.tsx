import React from "react";
import ReactDOM from "react-dom/client";

import { Showcase } from "./Showcase";

// public showcase of the caged items: what they do, their effort, how much
// of it customers have funded, and the licence once freed
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Showcase />
  </React.StrictMode>
);
