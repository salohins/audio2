import { buildInstructions } from "./promptBuilder.js";

export async function createRealtimeSessionAnswer({ apiKey, body, query, rootDir }) {
  const session = {
    type: "realtime",
    model: "gpt-realtime",
    instructions: buildInstructions({
      language: String(query.language || "ch"),
      meetingType: String(query.meetingType || "Discovery Call"),
      account: String(query.account || "Client"),
      rootDir
    }),
    output_modalities: ["text"],
    audio: {
      input: {
        noise_reduction: {
          type: query.audioSource === "shared" ? "far_field" : "near_field"
        },
        transcription: {
          model: "gpt-4o-transcribe",
          prompt: "Sales meeting audio. Recognize English, German, and Swiss German dialects. Preserve important sales and technical terms."
        },
        turn_detection: {
          type: "server_vad",
          threshold: 0.48,
          prefix_padding_ms: 300,
          silence_duration_ms: 650,
          interrupt_response: true,
          create_response: true
        }
      }
    }
  };

  const form = new FormData();
  form.set("sdp", body);
  form.set("session", JSON.stringify(session));

  const response = await fetch("https://api.openai.com/v1/realtime/calls", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`
    },
    body: form
  });

  return {
    ok: response.ok,
    status: response.status,
    answer: await response.text()
  };
}
