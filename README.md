# CallCoach AI

Real-time AI sales call coach for German, Swiss German, and English meetings.

## What it does

- Listens to live meeting audio.
- Transcribes German, Swiss German, and English speech.
- Shows short seller prompts: suggested response, objection handling, next best question, confidence, and quick phrases.
- Supports Windows-native calls through a local loopback helper for Zoom, Microsoft Teams, WhatsApp, browser calls, and other apps.

## Run

```powershell
npm install
python -m venv work\.venv
.\work\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm run dev
```

Then open:

```text
http://127.0.0.1:3000
```

The server loads `OPENAI_API_KEY` from `.env.local` in this project and also from:

```text
C:\Users\serge\Documents\Codex\2026-06-06\the-developer-selected-an-openai-api\.env.local
```

## Windows Call Audio

1. Open Zoom, Teams, WhatsApp, or another call app.
2. Make sure the call uses the same Windows default speaker and microphone you want captured.
3. In CallCoach AI, choose `Windows call audio`.
4. Confirm participant consent.
5. Click `Start listening`.

This mode captures Windows speaker output with WASAPI loopback and captures the default microphone as a separate stream, so the transcript can label call audio as `Client` and your microphone as `You`.

It does not yet identify multiple remote participants by name inside the same Windows output stream. For that, the app would need either platform-specific participant audio/captions or a buffered diarization layer.

## Notes

- Always get participant consent before recording, transcribing, or sending meeting audio to the AI service.
- The app keeps the OpenAI API key on the local server; it is not exposed to the browser.
- If the Windows listener cannot hear a call, check that the call app is playing through the default Windows output device.
