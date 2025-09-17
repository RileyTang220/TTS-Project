import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import axios from 'axios';
import dotenv from 'dotenv';
import { LRUCache } from 'lru-cache';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8787;
const REQUESTS_PER_MIN = Number(process.env.REQUESTS_PER_MIN || 60);
const CONCURRENCY = Number(process.env.CONCURRENCY || 1);
const CACHE_MAX_ITEMS = Number(process.env.CACHE_MAX_ITEMS || 100);
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 24 * 60 * 60 * 1000);

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static('.'));

// 简单速率限制：每分钟最多 REQUESTS_PER_MIN 次
const limiter = rateLimit({ windowMs: 60 * 1000, max: REQUESTS_PER_MIN });
app.use('/tts', limiter);
// 健康检查与环境可用性
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    port: PORT,
    openaiKeySet: Boolean(OPENAI_API_KEY),
    elevenKeySet: Boolean(ELEVEN_API_KEY),
    requestsPerMin: REQUESTS_PER_MIN,
    concurrency: CONCURRENCY
  });
});

// 并发阀门
let inFlight = 0;
async function withConcurrency(fn) {
  while (inFlight >= CONCURRENCY) {
    await new Promise(r => setTimeout(r, 50));
  }
  inFlight++;
  try { return await fn(); } finally { inFlight--; }
}

// 读取密钥（建议通过环境变量注入）
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const ELEVEN_API_KEY = process.env.ELEVEN_API_KEY || '';
const ELEVEN_DEFAULT_VOICE_ID = process.env.ELEVEN_DEFAULT_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';

// LRU 缓存（key: provider|voice|hash(text) -> Buffer）
const cache = new LRUCache({ max: CACHE_MAX_ITEMS, ttl: CACHE_TTL_MS });
import crypto from 'crypto';
const keyFor = (provider, voice, text) => `${provider}|${voice}|${crypto.createHash('sha1').update(text).digest('hex')}`;

// 指数退避重试
async function withRetry(fn, { attempts = 6, base = 1000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (err) {
      lastErr = err;
      const status = err?.response?.status || 0;
      const retryAfterHeader = err?.response?.headers?.['retry-after'] || err?.response?.headers?.['Retry-After'];
      const retryAfterMs = retryAfterHeader ? parseFloat(retryAfterHeader) * 1000 : 0;
      if (!(status === 429 || (status >= 500 && status < 600))) break;
      const delay = retryAfterMs || Math.min(base * Math.pow(2, i), 30000) + Math.floor(Math.random() * 700);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

app.post('/tts', async (req, res) => {
  // 后端 Render/Railway + 前端 Vercel
  const { provider = 'openai', text = '', voice = 'alloy', elevenVoiceId } = req.body || {};
  if (!text || typeof text !== 'string') return res.status(400).json({ error: 'text is required' });
  try {
    console.log('[TTS] inbound', { provider, voice, len: text.length });
    const cacheKey = keyFor(provider, provider === 'elevenlabs' ? (elevenVoiceId || ELEVEN_DEFAULT_VOICE_ID) : voice, text);
    const cached = cache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/mpeg');
      console.log('[TTS] cache hit', { provider, voice });
      return res.send(cached);
    }

    if (provider === 'elevenlabs') {
      if (!ELEVEN_API_KEY) return res.status(400).json({ error: 'ELEVEN_API_KEY not set on server' });
      const voiceId = elevenVoiceId || ELEVEN_DEFAULT_VOICE_ID;
      const response = await withConcurrency(() => withRetry(() => axios.post(
        `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
        {
          text: text,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.4, similarity_boost: 0.7 }
        },
        { headers: { 'xi-api-key': ELEVEN_API_KEY, 'Content-Type': 'application/json' }, responseType: 'arraybuffer', timeout: 60000 }
      )));
      res.setHeader('Content-Type', 'audio/mpeg');
      const buf = Buffer.from(response.data);
      cache.set(cacheKey, buf);
      console.log('[TTS] eleven success');
      return res.send(buf);
    } else {
      if (!OPENAI_API_KEY) return res.status(400).json({ error: 'OPENAI_API_KEY not set on server' });
      const response = await withConcurrency(() => withRetry(() => axios.post(
        'https://api.openai.com/v1/audio/speech',
        { model: 'gpt-4o-mini-tts', voice: voice, input: text, format: 'mp3' },
        { headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' }, responseType: 'arraybuffer', timeout: 60000 }
      )));
      res.setHeader('Content-Type', 'audio/mpeg');
      const buf = Buffer.from(response.data);
      cache.set(cacheKey, buf);
      console.log('[TTS] openai success');
      return res.send(buf);
    }
  } catch (err) {
    const status = err?.response?.status || 500;
    const data = err?.response?.data?.toString?.() || err?.message || 'Upstream error';
    console.error('[TTS] upstream error', { status, detail: data?.slice?.(0, 200) });
    return res.status(status).json({ error: 'TTS upstream failed', detail: data });
  }
});

app.listen(PORT, () => {
  console.log(`TTS proxy listening on http://localhost:${PORT}`);
});


