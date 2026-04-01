const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const OpenAI = require('openai');

const getGeminiApiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || null;
const getOpenAIApiKey = () => process.env.OPENAI_API_KEY || null;

const getProvider = () => {
  if (getGeminiApiKey()) {
    return 'gemini';
  }

  if (getOpenAIApiKey()) {
    return 'openai';
  }

  return null;
};

const getOpenAIClient = () => {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) {
    return null;
  }

  return new OpenAI({ apiKey });
};

const chatWithGemini = async (message) => {
  const apiKey = getGeminiApiKey();
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: 'You are JARVIS, a helpful AI assistant.' }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: message }],
          },
        ],
      }),
    }
  );

  const data = await response.json();
  if (!response.ok) {
    const apiMessage = data?.error?.message || `HTTP ${response.status}`;
    const error = new Error(apiMessage);
    error.status = response.status;
    throw error;
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim();

  return text || 'I was not able to generate a response.';
};

const chatWithOpenAI = async (message) => {
  const openai = getOpenAIClient();
  if (!openai) {
    throw new Error('OpenAI API key is missing.');
  }

  const response = await openai.chat.completions.create({
    model: 'gpt-4.1-mini',
    messages: [
      { role: 'system', content: 'You are JARVIS, a helpful AI assistant.' },
      { role: 'user', content: message.trim() }
    ],
    max_tokens: 300,
  });

  return response.choices?.[0]?.message?.content?.trim() || 'I was not able to generate a response.';
};

const detectIntent = (query) => {
  const normalized = query.toLowerCase().trim();

  if (normalized.includes('wikipedia') || normalized.startsWith('search ')) {
    return 'search_wikipedia';
  }

  if (['open youtube', 'youtube', 'open yt', 'yt'].some((phrase) => normalized.includes(phrase))) {
    return 'open_youtube';
  }

  if (['open google', 'google'].some((phrase) => normalized.includes(phrase))) {
    return 'open_google';
  }

  if (normalized.includes('time')) {
    return 'tell_time';
  }

  if (normalized.includes('stop') || normalized.includes('exit')) {
    return 'exit';
  }

  return 'unknown';
};

const fetchWikipediaSummary = async (query) => {
  const searchQuery = query
    .replace(/wikipedia/gi, '')
    .replace(/search/gi, '')
    .trim();

  if (!searchQuery) {
    return 'Tell me what you want to search on Wikipedia.';
  }

  const response = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(searchQuery)}`
  );

  if (!response.ok) {
    throw new Error('Wikipedia article not found.');
  }

  const data = await response.json();
  return data.extract || `I could not find a short Wikipedia summary for ${searchQuery}.`;
};

const handleIntent = async (message) => {
  const intent = detectIntent(message);

  if (intent === 'open_youtube') {
    return {
      response: 'Opening YouTube.',
      action: { type: 'open_url', url: 'https://www.youtube.com' },
    };
  }

  if (intent === 'open_google') {
    return {
      response: 'Opening Google.',
      action: { type: 'open_url', url: 'https://www.google.com' },
    };
  }

  if (intent === 'tell_time') {
    const time = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return { response: `The time is ${time}.` };
  }

  if (intent === 'exit') {
    return { response: 'Goodbye! Have a great day.' };
  }

  if (intent === 'search_wikipedia') {
    try {
      const summary = await fetchWikipediaSummary(message);
      return { response: `According to Wikipedia: ${summary}` };
    } catch (_error) {
      return { response: "Sorry, I couldn't find information on that Wikipedia topic." };
    }
  }

  return null;
};

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    provider: getProvider(),
    hasApiKey: Boolean(getProvider()),
  });
});

app.post('/api/chat', async (req, res) => {
  const { message } = req.body;

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'A non-empty message is required.' });
  }

  const provider = getProvider();
  if (!provider) {
    return res.status(500).json({
      error: 'No AI API key found. Add GEMINI_API_KEY or OPENAI_API_KEY to server/.env and restart the backend.',
    });
  }

  try {
    const commandResult = await handleIntent(message.trim());
    if (commandResult) {
      return res.json(commandResult);
    }

    const assistantMessage = provider === 'gemini'
      ? await chatWithGemini(message.trim())
      : await chatWithOpenAI(message.trim());
    res.json({ response: assistantMessage });
  } catch (error) {
    console.error('OpenAI request failed:', error);
    const errorMessage = error.message || 'Unexpected server error';
    const loweredMessage = errorMessage.toLowerCase();

    if (error.status === 429 || loweredMessage.includes('quota') || loweredMessage.includes('insufficient_quota') || loweredMessage.includes('resource has been exhausted')) {
      return res.status(429).json({
        error: 'API quota exceeded for the current provider. Add billing or replace the key with one that has available credits.',
      });
    }

    if (error.status === 401 || error.status === 403 || loweredMessage.includes('invalid api key') || loweredMessage.includes('incorrect api key') || loweredMessage.includes('api key not valid')) {
      return res.status(401).json({
        error: 'The configured API key is invalid. Update server/.env with a valid Gemini or OpenAI key and restart the backend.',
      });
    }

    res.status(error.status || 500).json({
      error: errorMessage,
    });
  }
});

const preferredPort = Number(process.env.PORT) || 5000;
const maxPortAttempts = 10;

const startServer = (port, attemptsRemaining = maxPortAttempts) => {
  const server = app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsRemaining > 0) {
      const fallbackPort = port + 1;
      console.warn(`Port ${port} is busy. Retrying on port ${fallbackPort}...`);
      startServer(fallbackPort, attemptsRemaining - 1);
      return;
    }

    console.error('Server failed to start:', error);
    process.exit(1);
  });
};

startServer(preferredPort);
