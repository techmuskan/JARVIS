import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const explicitApiUrl = process.env.REACT_APP_API_URL;
const localhostApiUrls = Array.from({ length: 51 }, (_, index) => `http://localhost:${5000 + index}`);
const currentOrigin = window.location.origin;
const defaultApiUrls = currentOrigin.includes('localhost')
  ? [currentOrigin, ...localhostApiUrls]
  : localhostApiUrls;
const API_BASE_URLS = explicitApiUrl ? [explicitApiUrl] : defaultApiUrls;
let resolvedApiBaseUrl = explicitApiUrl || null;

const stripMarkdownForSpeech = (text) =>
  text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const renderInlineFormatting = (text) => {
  const parts = text.split(/(\*\*.*?\*\*)/g);

  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }

    return part;
  });
};

const renderMessageText = (text) => {
  const lines = text.split('\n').filter((line, index, arr) => line.trim() || (index > 0 && arr[index - 1].trim()));
  const elements = [];
  let bulletItems = [];
  let numberItems = [];

  const flushLists = () => {
    if (bulletItems.length) {
      elements.push(
        <ul key={`ul-${elements.length}`} className="message-list">
          {bulletItems.map((item, index) => <li key={index}>{renderInlineFormatting(item)}</li>)}
        </ul>
      );
      bulletItems = [];
    }

    if (numberItems.length) {
      elements.push(
        <ol key={`ol-${elements.length}`} className="message-list">
          {numberItems.map((item, index) => <li key={index}>{renderInlineFormatting(item)}</li>)}
        </ol>
      );
      numberItems = [];
    }
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
    const numberMatch = trimmed.match(/^\d+\.\s+(.*)$/);

    if (bulletMatch) {
      numberItems.length && flushLists();
      bulletItems.push(bulletMatch[1]);
      return;
    }

    if (numberMatch) {
      bulletItems.length && flushLists();
      numberItems.push(numberMatch[1]);
      return;
    }

    flushLists();
    if (!trimmed) {
      return;
    }

    elements.push(
      <p key={`p-${index}`} className="message-paragraph">
        {renderInlineFormatting(trimmed)}
      </p>
    );
  });

  flushLists();
  return elements.length ? elements : text;
};

const isJsonResponse = (response) => {
  const contentType = response.headers.get('content-type') || '';
  return contentType.includes('application/json');
};

const findWorkingApiBaseUrl = async () => {
  if (resolvedApiBaseUrl) {
    return resolvedApiBaseUrl;
  }

  for (const baseUrl of API_BASE_URLS) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1200);
      const res = await fetch(`${baseUrl}/api/health`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok || !isJsonResponse(res)) {
        continue;
      }

      const data = await res.json();
      if (data?.ok) {
        resolvedApiBaseUrl = baseUrl;
        return baseUrl;
      }
    } catch (_error) {
      // Keep scanning candidate URLs until one responds.
    }
  }

  throw new Error(
    explicitApiUrl
      ? `Backend not reachable at ${explicitApiUrl}`
      : 'Backend not reachable on localhost ports 5000-5050'
  );
};

const postMessage = async (message) => {
  const baseUrl = await findWorkingApiBaseUrl();
  let res;

  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });
  } catch (_error) {
    throw new Error('Backend request failed. Make sure the backend is running and reachable.');
  }

  const data = isJsonResponse(res) ? await res.json() : null;
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }

  return data || { response: 'No response received', action: null };
};

function App() {
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'Hello! I am JARVIS, your AI Assistant. How can I help you today?' }
  ]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const messagesEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const synth = window.speechSynthesis;

  const speakText = (text, msgId = null) => {
    if (!text || !synth) {
      return;
    }

    if (synth.speaking) {
      synth.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => setSpeakingId(msgId);
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);

    synth.speak(utterance);
  };

  // Initialize Speech Recognition
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;
      recognitionRef.current.lang = 'en-US';

      recognitionRef.current.onstart = () => setListening(true);
      recognitionRef.current.onend = () => setListening(false);

      recognitionRef.current.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript) {
          setQuery(transcript);
        }
      };

      recognitionRef.current.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        setListening(false);
      };
    }
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleMicClick = () => {
    if (recognitionRef.current) {
      if (listening) {
        recognitionRef.current.stop();
      } else {
        setQuery('');
        recognitionRef.current.start();
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;

    // Add user message to chat
    setMessages(prev => [...prev, { role: 'user', text: query }]);
    setLoading(true);

    try {
      const data = await postMessage(query);
      const assistantMessage = data.response || 'No response received';
      setMessages(prev => {
        const nextMessages = [...prev, {
          role: 'assistant',
          text: assistantMessage
        }];
        speakText(stripMarkdownForSpeech(assistantMessage), nextMessages.length - 1);
        return nextMessages;
      });

      if (data.action?.type === 'open_url' && data.action.url) {
        window.open(data.action.url, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      const errorText = error.message || 'Unknown error';
      const suffix = errorText.toLowerCase().includes('backend')
        || errorText.toLowerCase().includes('not reachable')
        || errorText.toLowerCase().includes('running and reachable')
        ? ''
        : ' Update your OpenAI billing/key if this is an API quota issue.';

      setMessages(prev => [...prev, { 
        role: 'error', 
        text: `Error: ${errorText}.${suffix}` 
      }]);
    }
    
    setLoading(false);
    setQuery('');
  };

  return (
    <div className="App">
      <div className="chat-container">
        <div className="chat-header">
          <h1>🤖 JARVIS</h1>
          <p className="subtitle">AI Voice Assistant</p>
        </div>

        <div className="messages-container">
          {messages.map((msg, idx) => (
            <div key={idx} className={`message ${msg.role}`}>
              <div className="message-bubble">
                <div className="message-text">
                  {renderMessageText(msg.text)}
                </div>
                {msg.role === 'assistant' && (
                  <button
                    className={`speak-btn ${speakingId === idx ? 'speaking' : ''}`}
                    onClick={() => speakText(stripMarkdownForSpeech(msg.text), idx)}
                    title={speakingId === idx ? 'Stop' : 'Speak'}
                  >
                    {speakingId === idx ? '⏸️' : '🔊'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="message assistant">
              <div className="message-bubble loading">
                <span></span><span></span><span></span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSubmit} className="input-form">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={listening ? '🎤 Listening...' : 'Ask me anything or click 🎤'}
            disabled={loading}
            className="input-field"
          />
          <button
            type="button"
            onClick={handleMicClick}
            className={`mic-button ${listening ? 'active' : ''}`}
            title="Voice input"
          >
            {listening ? '⏹️' : '🎤'}
          </button>
          <button type="submit" disabled={loading} className="send-button">
            {loading ? '...' : '→'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default App;
