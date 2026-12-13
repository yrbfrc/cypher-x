# Cypher X

A fast, modular, modern WhatsApp bot — AI chat, stickers, group tools and a live status dashboard,
in a codebase you can actually read.

Built on [Baileys](https://github.com/WhiskeySockets/Baileys) (no browser, no Puppeteer) and
[Gemini](https://ai.google.dev/) for AI. No obfuscation, no remote code loading, no telemetry:
everything this bot does is in this repository.

## Why this exists

This started as a cleanup of a popular "Cypher X" WhatsApp bot zip. That version turned out to be a
143 KB obfuscated loader: on every start it silently downloaded the real bot from third-party
servers with your full environment (including your session credentials), self-updated from a
GitHub repo you didn't control, and pinged a hardcoded Telegram bot. None of that is defensible in
something that holds your WhatsApp login, so instead of patching it, this is a ground-up rewrite —
same idea, readable code, nothing phoning home.

## Features

- 🧠 **AI, any backend** — Gemini, Anthropic, or any OpenAI-compatible endpoint (OpenAI, Groq, OpenRouter, a local Ollama server, or an API you build yourself) — chat with per-chat memory, image description, summarizing, translation
- 🔁 **Auto-reply / auto-react** — optional, per-chat switches (`.autoreply off|dm|mention|all`, `.autoreact on|off`) for unprompted AI replies and emoji reactions; off by default
- 🎨 **Stickers** — image / GIF / video → sticker (with pack & author metadata), sticker → image
- 👥 **Group tools** — tag all, hidetag, kick/promote/demote, anti-link, welcome/goodbye, polls, mute
- 🧰 **Tools** — sandboxed calculator, weather, dictionary, crypto & currency, world clock, QR codes, text-to-speech
- 🎲 **Fun** — 8-ball, dice, coin flip, jokes, facts, quotes
- 📊 **Live dashboard** — uptime, command stats, system info at `/`, JSON at `/api/status`, `/healthz` for uptime monitors
- 🔌 **Plugin command system** — drop a file in `src/commands/`, export a command object, done
- 🔐 **Built-in safety** — per-command cooldowns, flood protection, owner/admin/group guards, banned-user list
- 🧪 **Tested** — Vitest unit tests, ESLint + Prettier, GitHub Actions CI, Dependabot
- 🐳 **Deploy anywhere** — Docker (multi-stage, non-root, healthcheck), Heroku, Railway, or plain Node

## Quick start

```bash
git clone https://github.com/yrbfrc/cypher-x.git
cd cypher-x
npm install
cp .env.example .env     # then edit OWNER_NUMBERS at least
npm start
```

Scan the QR code shown in your terminal with WhatsApp → **Linked devices** → **Link a device**.
Prefer a pairing code instead? Set `PAIRING_NUMBER=<your number>` in `.env` and an 8-character code
will be printed to link with **Link with phone number** instead.

Open `http://localhost:3000` for the live status dashboard.

### Docker

```bash
cp .env.example .env     # then edit it
docker compose up -d --build
docker compose logs -f   # watch for the QR code / pairing code on first run
```

Your WhatsApp login lives in the `session/` folder (mounted as a volume) — keep it as private as a
password, since anyone holding it can act as your account.

### Deploy

| Platform         | How                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Docker / VPS     | `docker compose up -d --build` (see above)                                                               |
| Heroku / Railway | Push this repo, set `OWNER_NUMBERS` and `PAIRING_NUMBER` as config vars (`Procfile`/`app.json` included) |
| Plain Node       | `npm ci --omit=dev && npm start` (Node ≥ 20.12; install `ffmpeg` for video stickers)                     |

## Configuration

All configuration is environment variables — see [`.env.example`](.env.example) for the full list
with comments. The important ones:

| Variable                                  | Meaning                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OWNER_NUMBERS`                           | Your WhatsApp number(s), digits only, comma-separated. Run `.whoami` after linking to confirm the format.                                                                                                                                                                                                                                                                           |
| `PAIRING_NUMBER`                          | Set this to link with a pairing code instead of a QR code.                                                                                                                                                                                                                                                                                                                          |
| `PREFIXES`                                | Command prefixes, default `. ! /`                                                                                                                                                                                                                                                                                                                                                   |
| `MODE`                                    | `public` (anyone can use it) or `private` (owner only) — can also be changed live with `.mode`                                                                                                                                                                                                                                                                                      |
| `AI_PROVIDER`                             | `gemini` (default), `openai`, or `anthropic`. Only that provider's section in `.env` needs filling in — see `.env.example`. `openai` also covers Groq, OpenRouter, a local Ollama server, or an API you build yourself, since they all speak the same request format. Without a working provider, AI commands reply with a clear "not configured" message instead of failing oddly. |
| `AUTOREPLY_DEFAULT` / `AUTOREACT_DEFAULT` | Off by default. Each chat can turn them on live with `.autoreply off\|dm\|mention\|all` and `.autoreact on\|off`.                                                                                                                                                                                                                                                                   |
| `DASHBOARD_TOKEN`                         | Optional but recommended if the dashboard is reachable from the internet — protects `/api/status`.                                                                                                                                                                                                                                                                                  |

## Commands

Run `.menu` in a chat for the live, always-up-to-date list. The table below is generated from the
same source (`npm run docs`):

<!-- commands:start -->

### Ai

| Command                                              | What it does                                                                                   |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `.ai <question>` _(also: ask, chat, gemini)_         | Chat with the AI (remembers the last few messages; attach/reply with an image to ask about it) |
| `.aiprovider`                                        | Show which AI backend and model are currently configured                                       |
| `.aiclear` _(also: reset)_                           | Forget the AI conversation in this chat                                                        |
| `.describe [what to look for]` _(also: vision, ocr)_ | Describe or read text in an image (send or reply to a picture)                                 |
| `.summarize [text]` _(also: tldr)_                   | Summarize the message you reply to (or the text you give)                                      |
| `.tr <language> [text]` _(also: translate)_          | Translate text (or the replied message) into a language                                        |

### Automation

| Command         | What it does |
| --------------- | ------------ |
| `.autoreply off | dm           | mention                                                                        | all` | Switch for unprompted AI replies in this chat: off, dm, mention, or all |
| `.autoreact on  | off`         | Switch for emoji reactions to messages (links, jokes, greetings…) — no AI call |

### Fun

| Command                                 | What it does                                     |
| --------------------------------------- | ------------------------------------------------ |
| `.8ball <question>` _(also: eightball)_ | Ask the magic 8-ball                             |
| `.flip` _(also: coin)_                  | Flip a coin                                      |
| `.dice [NdM]` _(also: roll)_            | Roll dice — 6-sided by default, or NdM like 2d20 |
| `.choose option1                        | option2                                          | …` _(also: pick)_ | Let the bot decide between options |
| `.joke`                                 | A random joke                                    |
| `.fact`                                 | A random fact                                    |
| `.quote`                                | An inspiring quote                               |

### General

| Command                                  | What it does                                                |
| ---------------------------------------- | ----------------------------------------------------------- |
| `.menu [category]` _(also: m, commands)_ | Show all commands, or one category                          |
| `.help <command>` _(also: h)_            | Explain a single command                                    |
| `.ping` _(also: p)_                      | Check that the bot is alive and how fast it answers         |
| `.status` _(also: uptime, sys)_          | Uptime and server stats                                     |
| `.stats`                                 | Most used commands                                          |
| `.about` _(also: info)_                  | About this bot                                              |
| `.repo` _(also: source)_                 | Link to the source code                                     |
| `.owner` _(also: creator)_               | Get the owner's contact card                                |
| `.whoami`                                | Show how WhatsApp identifies you (useful for OWNER_NUMBERS) |

### Group

| Command                                 | What it does                                   |
| --------------------------------------- | ---------------------------------------------- |
| `.tagall [message]` _(also: everyone)_  | Mention every member                           |
| `.hidetag <message>` _(also: announce)_ | Send a message that silently notifies everyone |
| `.kick @user` _(also: remove)_          | Remove a member                                |
| `.promote @user`                        | Make a member an admin                         |
| `.demote @user`                         | Remove admin rights from a member              |
| `.antilink off                          | invite                                         | all`                               | Delete links from non-admins (invite = WhatsApp invites only, all = any link) |
| `.welcome on                            | off`                                           | Turn the welcome message on or off |
| `.goodbye on                            | off`                                           | Turn the goodbye message on or off |
| `.groupinfo` _(also: ginfo)_            | Show info about this group                     |
| `.invitelink` _(also: link)_            | Get the group invite link                      |
| `.mute` _(also: close)_                 | Only admins can send messages                  |
| `.unmute` _(also: open)_                | Let everyone send messages again               |
| `.poll Question                         | option 1                                       | option 2 …`                        | Create a WhatsApp poll                                                        |

### Media

| Command                                         | What it does                                          |
| ----------------------------------------------- | ----------------------------------------------------- |
| `.sticker [pack                                 | author] (send or reply to media)` _(also: s, stiker)_ | Make a sticker from an image, GIF or short video |
| `.toimg (reply to a sticker)` _(also: toimage)_ | Turn a sticker back into an image                     |

### Owner

| Command          | What it does                                                               |
| ---------------- | -------------------------------------------------------------------------- |
| `.mode public    | private`                                                                   | Switch between public (everyone) and private (owner only) |
| `.ban @user`     | Stop the bot from responding to a user                                     |
| `.unban @user`   | Let a banned user use the bot again                                        |
| `.block @user`   | Block a WhatsApp user                                                      |
| `.unblock @user` | Unblock a WhatsApp user                                                    |
| `.leave`         | Make the bot leave this group                                              |
| `.restart`       | Restart the bot (needs Docker, PM2, systemd or a panel that auto-restarts) |

### Tools

| Command                                                | What it does                                                     |
| ------------------------------------------------------ | ---------------------------------------------------------------- |
| `.calc <expression>` _(also: calculate, math)_         | Calculator with units and functions (e.g. 5 km to mi, sqrt(144)) |
| `.weather <city>` _(also: w)_                          | 3-day weather forecast for any place                             |
| `.define <word>` _(also: dict)_                        | English dictionary definition                                    |
| `.crypto <coin e.g. btc>` _(also: price)_              | Live crypto price in USD and KES                                 |
| `.convert <amount> <from> <to>` _(also: fx, currency)_ | Convert currencies                                               |
| `.time [city or Area/Zone]` _(also: clock)_            | Current time in a city or IANA timezone                          |
| `.qr <text>`                                           | Turn text or a link into a QR code                               |
| `.tts [lang] <text>` _(also: say)_                     | Text to speech (optional language code first, e.g. sw)           |
| `.password [length 8-64]` _(also: pass)_               | Generate a strong random password (private chat only)            |

<!-- commands:end -->

## Architecture

```
src/
  index.js          entry point: loads config, commands, starts the bot + dashboard
  config.js          env vars → validated, typed config (zod)
  core/
    bot.js            owns the WhatsApp socket: login, reconnects, event wiring
    context.js         builds the per-message `ctx` object every command receives
    handler.js         routing, permissions, cooldowns, rate limiting, error handling
    registry.js         loads & validates commands from src/commands/
    store.js            tiny JSON database (settings, bans, stats)
    groups.js           group metadata cache + admin checks
    moderation.js       anti-link
    dashboard.js        the /healthz, /api/status and status page server
    limiter.js           cooldown + rate-limit primitives
    errors.js            UserError — a message safe to show directly in chat
  lib/               stateless helpers: jid parsing, text, http, ai, calc, stickers
  commands/          one file per category — add a file here to add commands
  web/                static dashboard page (HTML/CSS/JS, no build step)
test/                Vitest unit tests mirroring src/
```

### Writing a command

```js
// src/commands/mycommand.js
export default {
  name: 'hello',
  category: 'fun',
  description: 'Say hello',
  async run(ctx) {
    await ctx.reply(`Hello, ${ctx.pushName || 'there'}!`);
  },
};
```

Drop the file in `src/commands/`, restart the bot — it's loaded and validated automatically. See
any existing file for cooldowns, `owner`/`group`/`admin`/`botAdmin` guards, media handling
(`ctx.getMedia()`) and more.

## Development

```bash
npm run dev     # auto-restart on change
npm test        # vitest
npm run lint    # eslint
npm run format  # prettier --write
npm run check   # lint + format:check + test (what CI runs)
```

## Security

See [SECURITY.md](SECURITY.md). Short version: your `session/` folder is your WhatsApp login —
never share it or commit it. This bot makes no network calls other than WhatsApp itself, Gemini (if
configured) and the specific public APIs each tool command uses.

## License

MIT — see [LICENSE](LICENSE). Made by **Spartan** ([yrbfrc](https://github.com/yrbfrc)).
