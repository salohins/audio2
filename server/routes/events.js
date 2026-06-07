import express from "express";

export function createEventHub() {
  const clients = new Set();

  function broadcastEvent(payload) {
    const line = `data: ${JSON.stringify(payload)}\n\n`;
    for (const client of clients) {
      client.write(line);
    }
  }

  const router = express.Router();
  router.get("/api/events", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    res.write(`data: ${JSON.stringify({ type: "server.ready" })}\n\n`);
    clients.add(res);
    req.on("close", () => clients.delete(res));
  });

  return { router, broadcastEvent };
}
