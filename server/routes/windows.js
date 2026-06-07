import express from "express";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { requireOpenAiKey } from "../services/coachingService.js";

export function createWindowsRouter({ rootDir, broadcastEvent, getWindowsProcess, setWindowsProcess }) {
  const router = express.Router();

  router.get("/api/windows/status", (_req, res) => {
    res.json({ running: Boolean(getWindowsProcess()), openaiKeyConfigured: Boolean(process.env.OPENAI_API_KEY) });
  });

  router.post("/api/windows/start", (req, res) => {
    if (!requireOpenAiKey(res)) return;
    if (getWindowsProcess()) {
      res.json({ ok: true, alreadyRunning: true });
      return;
    }

    const args = [
      path.join(rootDir, "scripts", "windows_loopback_agent.py"),
      "--language", String(req.body.language || "ch"),
      "--meeting-type", String(req.body.meetingType || "Discovery Call"),
      "--account", String(req.body.account || "Client"),
      "--source", String(req.body.source || "mixed"),
      "--roleplay-speaker", String(req.body.roleplaySpeaker || "Client")
    ];

    const windowsProcess = spawn(resolvePythonExecutable(rootDir), args, {
      cwd: rootDir,
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
    setWindowsProcess(windowsProcess);

    windowsProcess.stdout.setEncoding("utf8");
    windowsProcess.stdout.on("data", (chunk) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          broadcastEvent(JSON.parse(line));
        } catch {
          broadcastEvent({ type: "helper.log", message: line.trim() });
        }
      }
    });

    windowsProcess.stderr.setEncoding("utf8");
    windowsProcess.stderr.on("data", (chunk) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (line.trim()) broadcastEvent({ type: "helper.stderr", message: line.trim() });
      }
    });

    windowsProcess.on("exit", (code) => {
      broadcastEvent({ type: "windows.stopped", code });
      setWindowsProcess(null);
    });

    broadcastEvent({ type: "windows.started" });
    res.json({ ok: true });
  });

  router.post("/api/roleplay/speaker", (req, res) => {
    const speaker = String(req.body.speaker || "");
    if (!["Client", "You"].includes(speaker)) {
      res.status(400).json({ error: "speaker must be Client or You" });
      return;
    }
    const windowsProcess = getWindowsProcess();
    if (!windowsProcess || !windowsProcess.stdin?.writable) {
      res.status(409).json({ error: "No active roleplay listener." });
      return;
    }
    windowsProcess.stdin.write(`${JSON.stringify({ type: "roleplay.speaker", speaker })}\n`);
    broadcastEvent({ type: "roleplay.speaker", speaker });
    res.json({ ok: true, speaker });
  });

  router.post("/api/windows/stop", (_req, res) => {
    const windowsProcess = getWindowsProcess();
    if (windowsProcess) {
      windowsProcess.kill();
      setWindowsProcess(null);
    }
    broadcastEvent({ type: "windows.stopped" });
    res.json({ ok: true });
  });

  return router;
}

function resolvePythonExecutable(rootDir) {
  const venvPython = path.join(rootDir, "work", ".venv", "Scripts", "python.exe");
  return fs.existsSync(venvPython) ? venvPython : "python";
}
