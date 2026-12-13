import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { UserError, usage } from '../core/errors.js';
import { calculate } from '../lib/calc.js';
import { fetchBuffer, fetchJson } from '../lib/http.js';
import { truncate } from '../lib/text.js';

const WMO = {
  0: ['☀️', 'Clear sky'],
  1: ['🌤️', 'Mostly clear'],
  2: ['⛅', 'Partly cloudy'],
  3: ['☁️', 'Overcast'],
  45: ['🌫️', 'Fog'],
  48: ['🌫️', 'Rime fog'],
  51: ['🌦️', 'Light drizzle'],
  53: ['🌦️', 'Drizzle'],
  55: ['🌧️', 'Heavy drizzle'],
  61: ['🌧️', 'Light rain'],
  63: ['🌧️', 'Rain'],
  65: ['🌧️', 'Heavy rain'],
  71: ['🌨️', 'Light snow'],
  73: ['🌨️', 'Snow'],
  75: ['❄️', 'Heavy snow'],
  80: ['🌦️', 'Rain showers'],
  81: ['🌧️', 'Heavy showers'],
  82: ['⛈️', 'Violent showers'],
  95: ['⛈️', 'Thunderstorm'],
  96: ['⛈️', 'Thunderstorm, hail'],
  99: ['⛈️', 'Severe thunderstorm'],
};
const wmo = (code) => WMO[code] ?? ['🌡️', 'Unknown'];

const COINS = {
  btc: 'bitcoin',
  eth: 'ethereum',
  sol: 'solana',
  bnb: 'binancecoin',
  xrp: 'ripple',
  doge: 'dogecoin',
  ada: 'cardano',
  usdt: 'tether',
  ltc: 'litecoin',
  ton: 'the-open-network',
  trx: 'tron',
  dot: 'polkadot',
};

const CITY_ZONES = {
  nairobi: 'Africa/Nairobi',
  kampala: 'Africa/Kampala',
  lagos: 'Africa/Lagos',
  cairo: 'Africa/Cairo',
  johannesburg: 'Africa/Johannesburg',
  london: 'Europe/London',
  paris: 'Europe/Paris',
  berlin: 'Europe/Berlin',
  dubai: 'Asia/Dubai',
  mumbai: 'Asia/Kolkata',
  delhi: 'Asia/Kolkata',
  singapore: 'Asia/Singapore',
  tokyo: 'Asia/Tokyo',
  sydney: 'Australia/Sydney',
  newyork: 'America/New_York',
  chicago: 'America/Chicago',
  losangeles: 'America/Los_Angeles',
  saopaulo: 'America/Sao_Paulo',
};

export default [
  {
    name: 'calc',
    aliases: ['calculate', 'math'],
    category: 'tools',
    description: 'Calculator with units and functions (e.g. 5 km to mi, sqrt(144))',
    usage: '<expression>',
    async run(ctx) {
      if (!ctx.rest) throw usage(ctx, '<expression>');
      await ctx.reply(`🧮 ${ctx.rest}\n= *${calculate(ctx.rest)}*`);
    },
  },
  {
    name: 'weather',
    aliases: ['w'],
    category: 'tools',
    description: '3-day weather forecast for any place',
    usage: '<city>',
    cooldown: 5,
    async run(ctx) {
      if (!ctx.rest) throw usage(ctx, '<city>');
      const geo = await fetchJson(
        `https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(ctx.rest)}`,
      );
      const place = geo.results?.[0];
      if (!place) throw new UserError(`📍 I couldn't find a place called *${ctx.rest}*.`);
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3';
      const w = await fetchJson(url);
      const [icon, label] = wmo(w.current.weather_code);
      const days = w.daily.time.map((d, i) => {
        const [di] = wmo(w.daily.weather_code[i]);
        const name = new Date(`${d}T12:00:00Z`).toLocaleDateString('en', { weekday: 'short', timeZone: 'UTC' });
        return `${di} ${name}: ${Math.round(w.daily.temperature_2m_min[i])}°–${Math.round(w.daily.temperature_2m_max[i])}°C · ☔ ${w.daily.precipitation_probability_max[i] ?? 0}%`;
      });
      await ctx.reply(
        [
          `${icon} *${place.name}${place.country ? `, ${place.country}` : ''}*`,
          `${label} · *${Math.round(w.current.temperature_2m)}°C* (feels ${Math.round(w.current.apparent_temperature)}°)`,
          `💧 ${w.current.relative_humidity_2m}%  💨 ${Math.round(w.current.wind_speed_10m)} km/h`,
          '',
          ...days,
        ].join('\n'),
      );
    },
  },
  {
    name: 'define',
    aliases: ['dict'],
    category: 'tools',
    description: 'English dictionary definition',
    usage: '<word>',
    cooldown: 5,
    async run(ctx) {
      const word = ctx.args[0];
      if (!word) throw usage(ctx, '<word>');
      let data;
      try {
        data = await fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
      } catch (err) {
        if (/HTTP 404/.test(err.message)) throw new UserError(`📖 No definition found for *${word}*.`);
        throw err;
      }
      const entry = data[0];
      const lines = entry.meanings.slice(0, 3).map((m) => `_${m.partOfSpeech}_ — ${m.definitions[0].definition}`);
      await ctx.reply(`📖 *${entry.word}* ${entry.phonetic ?? ''}\n\n${lines.join('\n')}`);
    },
  },
  {
    name: 'crypto',
    aliases: ['price'],
    category: 'tools',
    description: 'Live crypto price in USD and KES',
    usage: '<coin e.g. btc>',
    cooldown: 5,
    async run(ctx) {
      const sym = (ctx.args[0] ?? 'btc').toLowerCase();
      const id = COINS[sym] ?? sym;
      const data = await fetchJson(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd,kes&include_24hr_change=true`,
      );
      const p = data[id];
      if (!p) throw new UserError(`🪙 Unknown coin *${sym}*. Try btc, eth, sol…`);
      const change = p.usd_24h_change ?? 0;
      await ctx.reply(
        `🪙 *${id}*\n💵 $${p.usd.toLocaleString('en')}\n🇰🇪 KSh ${p.kes?.toLocaleString('en') ?? '—'}\n${change >= 0 ? '📈' : '📉'} ${change.toFixed(2)}% (24h)`,
      );
    },
  },
  {
    name: 'convert',
    aliases: ['fx', 'currency'],
    category: 'tools',
    description: 'Convert currencies',
    usage: '<amount> <from> <to>',
    cooldown: 5,
    async run(ctx) {
      const m = /^([\d.,]+)\s*([a-z]{3})\s+(?:to\s+|in\s+)?([a-z]{3})$/i.exec(ctx.rest);
      if (!m) throw usage(ctx, '<amount> <from> <to>  — e.g. ' + ctx.prefix + 'convert 100 usd kes');
      const amount = Number(m[1].replace(/,/g, ''));
      const [from, to] = [m[2].toUpperCase(), m[3].toUpperCase()];
      if (!Number.isFinite(amount)) throw usage(ctx, '<amount> <from> <to>');
      const data = await fetchJson(`https://open.er-api.com/v6/latest/${from}`);
      const rate = data.rates?.[to];
      if (data.result !== 'success' || !rate) throw new UserError(`💱 I don't know the currency pair ${from}/${to}.`);
      await ctx.reply(
        `💱 ${amount.toLocaleString('en')} ${from} = *${(amount * rate).toLocaleString('en', { maximumFractionDigits: 2 })} ${to}*\n_1 ${from} = ${rate} ${to}_`,
      );
    },
  },
  {
    name: 'time',
    aliases: ['clock'],
    category: 'tools',
    description: 'Current time in a city or IANA timezone',
    usage: '[city or Area/Zone]',
    async run(ctx) {
      const raw = ctx.rest || ctx.config.timezone;
      const zone = CITY_ZONES[raw.toLowerCase().replace(/\s+/g, '')] ?? raw;
      try {
        const now = new Date();
        const text = new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'full',
          timeStyle: 'medium',
          timeZone: zone,
        }).format(now);
        await ctx.reply(`🕒 *${zone}*\n${text}`);
      } catch {
        throw new UserError('🕒 Unknown timezone. Try a city like *nairobi* or a zone like *Europe/Paris*.');
      }
    },
  },
  {
    name: 'qr',
    category: 'tools',
    description: 'Turn text or a link into a QR code',
    usage: '<text>',
    cooldown: 5,
    async run(ctx) {
      const text = ctx.rest || ctx.quotedText;
      if (!text) throw usage(ctx, '<text>');
      const image = await QRCode.toBuffer(truncate(text, 900), { type: 'png', width: 512, margin: 2 });
      await ctx.send({ image, caption: '✅ Your QR code' }, { quoted: ctx.msg });
    },
  },
  {
    name: 'tts',
    aliases: ['say'],
    category: 'tools',
    description: 'Text to speech (optional language code first, e.g. sw)',
    usage: '[lang] <text>',
    cooldown: 8,
    async run(ctx) {
      const [first, ...rest] = ctx.args;
      let lang = 'en';
      let text = ctx.rest;
      if (first && rest.length && /^[a-z]{2}(-[A-Za-z]{2})?$/.test(first)) {
        lang = first;
        text = rest.join(' ');
      }
      text ||= ctx.quotedText;
      if (!text) throw usage(ctx, '[lang] <text>');
      if (text.length > 200) throw new UserError('🔊 Keep it under 200 characters.');
      const audio = await fetchBuffer(
        `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`,
      );
      await ctx.send({ audio, mimetype: 'audio/mpeg', ptt: false }, { quoted: ctx.msg });
    },
  },
  {
    name: 'password',
    aliases: ['pass'],
    category: 'tools',
    description: 'Generate a strong random password (private chat only)',
    usage: '[length 8-64]',
    cooldown: 5,
    async run(ctx) {
      if (ctx.isGroup) throw new UserError('🔐 For safety, ask me in a private chat — not in a group.');
      const length = Math.min(64, Math.max(8, Number.parseInt(ctx.args[0], 10) || 16));
      const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+?';
      const pass = Array.from({ length }, () => charset[crypto.randomInt(charset.length)]).join('');
      await ctx.reply(`🔐 \`${pass}\`\n_Generated locally — never stored._`);
    },
  },
];
