import "dotenv/config";
import dotenv from "dotenv";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { createEventHub } from "./routes/events.js";
import { createKnowledgeRouter } from "./routes/knowledge.js";
import { createRealtimeRouter } from "./routes/realtime.js";
import { createWindowsRouter } from "./routes/windows.js";

dotenv.config({ path: ".env.local", override: true });
dotenv.config({
  path: "C:\\Users\\serge\\Documents\\Codex\\2026-06-06\\the-developer-selected-an-openai-api\\.env.local",
  override: false
});

const __filename = fileURLToPath(import.meta.url);
const serverDir = path.dirname(__filename);
const rootDir = path.resolve(serverDir, "..");
const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 3000);

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.text({ type: ["application/sdp", "text/plain"], limit: "2mb" }));

let windowsProcess = null;
const { router: eventsRouter, broadcastEvent } = createEventHub();

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    openaiKeyConfigured: Boolean(process.env.OPENAI_API_KEY),
    windowsListenerRunning: Boolean(windowsProcess),
    mode: isProduction ? "production" : "development"
  });
});

app.use(eventsRouter);
app.use(createKnowledgeRouter({ rootDir }));
app.use(createWindowsRouter({
  rootDir,
  broadcastEvent,
  getWindowsProcess: () => windowsProcess,
  setWindowsProcess: (processRef) => {
    windowsProcess = processRef;
  }
}));
app.use(createRealtimeRouter({ rootDir }));

if (!isProduction) {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa"
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.join(rootDir, "dist")));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(rootDir, "dist", "index.html"));
  });
}

app.listen(port, "127.0.0.1", () => {
  console.log(`CallCoach AI running at http://127.0.0.1:${port}`);
});
