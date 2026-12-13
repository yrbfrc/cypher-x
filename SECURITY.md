# Security

- **Never share the `session/` folder or your `.env`.** Anyone holding the session can act as your WhatsApp account.
- Cypher X never downloads or runs remote code and sends no telemetry. The only outbound traffic is WhatsApp itself, the
  Gemini API (only if you set `GEMINI_API_KEY`) and the public APIs used by specific commands (weather, currency, …).
- Set `DASHBOARD_TOKEN` when the dashboard is reachable from the internet.
- Found a vulnerability? Please open a private security advisory on GitHub instead of a public issue.
