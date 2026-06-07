export async function startWindowsListener(payload) {
  const response = await fetch("/api/windows/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Could not start Windows listener.");
  }
  return response.json();
}

export async function stopWindowsListener() {
  return fetch("/api/windows/stop", { method: "POST" });
}

export async function setRoleplaySpeaker(speaker) {
  return fetch("/api/roleplay/speaker", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ speaker })
  });
}

export async function createRealtimeAnswer(params, offerSdp) {
  const response = await fetch(`/api/realtime/sdp?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/sdp" },
    body: offerSdp
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Realtime session failed.");
  }
  return { type: "answer", sdp: await response.text() };
}

export async function loadKnowledge() {
  const response = await fetch("/api/knowledge");
  if (!response.ok) {
    throw new Error("Could not load knowledge settings.");
  }
  return response.json();
}

export async function saveKnowledge(knowledge) {
  const response = await fetch("/api/knowledge", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ knowledge })
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Could not save knowledge settings.");
  }
  return response.json();
}
