import { createRoot } from "react-dom/client";
import "@/styles/globals.css";
import "./viewer.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(<App />);

// 把程式檔存在裝置上：下次開啟不用等網路，離線也開得起來（開發模式不啟用）
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
}
