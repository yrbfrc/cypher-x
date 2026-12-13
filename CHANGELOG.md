# Changelog

## 2.0.0

Ground-up rewrite of Cypher X.

- Readable, modular ES-module codebase (no obfuscation, no remote code loading, no telemetry)
- Baileys 7 with QR or pairing-code login and exponential-backoff reconnects
- Plugin command system with automatic loading, validation, cooldowns, rate limiting, owner/group/admin guards
- Gemini AI chat with per-chat memory, image description, summaries and translation
- Stickers (image, GIF, video) with pack metadata, sticker → image
- Group tools: tag all, hidetag, kick, promote/demote, anti-link, welcome/goodbye, polls, mute/unmute
- Tools: calculator (sandboxed), weather, dictionary, crypto, currency, time, QR, text-to-speech
- Live status dashboard + `/healthz`, optional token protection
- ESLint, Prettier, Vitest, GitHub Actions CI, Dependabot, multi-stage non-root Docker image
