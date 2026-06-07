import express from "express";
import { requireOpenAiKey } from "../services/coachingService.js";
import { createRealtimeSessionAnswer } from "../services/openaiRealtime.js";

export function createRealtimeRouter({ rootDir }) {
  const router = express.Router();

  router.post("/api/realtime/sdp", async (req, res) => {
    if (!requireOpenAiKey(res)) return;

    try {
      const result = await createRealtimeSessionAnswer({
        apiKey: process.env.OPENAI_API_KEY,
        body: req.body,
        query: req.query,
        rootDir
      });

      if (!result.ok) {
        res.status(result.status).send(result.answer);
        return;
      }

      res.type("application/sdp").send(result.answer);
    } catch (error) {
      console.error("Realtime session error:", error);
      res.status(500).json({ error: "Failed to create realtime session." });
    }
  });

  return router;
}
