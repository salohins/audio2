export function requireOpenAiKey(res) {
  if (process.env.OPENAI_API_KEY) return true;
  res.status(500).json({ error: "OPENAI_API_KEY is not configured on the server." });
  return false;
}
