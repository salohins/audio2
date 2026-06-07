import express from "express";
import { knowledgeMeta, readKnowledge, writeKnowledge } from "../services/knowledgeService.js";

export function createKnowledgeRouter({ rootDir }) {
  const router = express.Router();

  router.get("/api/knowledge", (_req, res) => {
    res.json({
      fields: knowledgeMeta(),
      knowledge: readKnowledge(rootDir)
    });
  });

  router.put("/api/knowledge", (req, res) => {
    res.json({
      ok: true,
      fields: knowledgeMeta(),
      knowledge: writeKnowledge(rootDir, req.body?.knowledge || req.body || {})
    });
  });

  return router;
}
