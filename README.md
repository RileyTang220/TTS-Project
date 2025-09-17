# TTS 代理服务器

一个支持 OpenAI 和 ElevenLabs 的文本转语音（TTS）代理服务器，提供统一的API接口和缓存功能。

## 功能特性

- 🎯 支持 OpenAI 和 ElevenLabs TTS 服务
- 🚀 内置缓存机制，提高响应速度
- 🔄 自动重试和指数退避
- 🛡️ 速率限制和并发控制
- 🌐 CORS 支持，可跨域访问
- 📱 简洁的 Web 界面

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 文件并重命名为 `.env`：

```bash
cp .env.example .env
```

然后编辑 `.env` 文件，填入你的API密钥：

```env
# OpenAI API配置
OPENAI_API_KEY=your_openai_api_key_here

# ElevenLabs API配置  
ELEVEN_API_KEY=your_elevenlabs_api_key_here
ELEVEN_DEFAULT_VOICE_ID=21m00Tcm4TlvDq8ikWAM

# 服务器配置
PORT=8787
REQUESTS_PER_MIN=60
CONCURRENCY=1

# 缓存配置
CACHE_MAX_ITEMS=100
CACHE_TTL_MS=86400000
```

### 3. 启动服务器

```bash
npm start
```

服务器将在 `http://localhost:8787` 启动。

### 4. 使用Web界面

打开浏览器访问 `http://localhost:8787`，即可使用简洁的TTS播放器界面。

## API 接口

### POST /tts

生成语音文件。

**请求参数：**
```json
{
  "provider": "openai",  // 或 "elevenlabs"
  "text": "要转换的文本",
  "voice": "alloy",      // OpenAI 语音选择
  "elevenVoiceId": "21m00Tcm4TlvDq8ikWAM"  // ElevenLabs 语音ID
}
```

**响应：**
- 成功：返回 MP3 音频文件
- 失败：返回 JSON 错误信息

### GET /health

健康检查接口。

**响应：**
```json
{
  "ok": true,
  "port": 8787,
  "openaiKeySet": true,
  "elevenKeySet": false,
  "requestsPerMin": 60,
  "concurrency": 1
}
```

## 配置说明

| 环境变量 | 默认值 | 说明 |
|---------|--------|------|
| `PORT` | 8787 | 服务器端口 |
| `REQUESTS_PER_MIN` | 60 | 每分钟请求限制 |
| `CONCURRENCY` | 1 | 并发请求数 |
| `CACHE_MAX_ITEMS` | 100 | 缓存最大条目数 |
| `CACHE_TTL_MS` | 86400000 | 缓存过期时间（毫秒）|

## 部署

### Vercel 部署

1. Fork 此仓库
2. 在 Vercel 中导入项目
3. 设置环境变量
4. 部署

### Railway 部署

1. 连接 GitHub 仓库
2. 设置环境变量
3. 部署

### Docker 部署

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 8787
CMD ["npm", "start"]
```

## 注意事项

- ⚠️ 请勿将 `.env` 文件提交到版本控制系统
- 🔑 API 密钥请妥善保管，避免泄露
- 📊 建议根据使用量调整速率限制和并发数
- 💰 注意 API 使用费用，建议设置合理的缓存策略

## 许可证

MIT License
