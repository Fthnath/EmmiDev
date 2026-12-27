/**
 * EmmiDev Weather — AI Weather Assistant
 * Uses Groq API (user provides key in Settings) OR WebLLM (in-browser, no key).
 */

import { CONFIG, getApiKey } from '../config.js';
import { Storage } from '../core/storage.js';
import { AppState } from '../core/state.js';
import { Toast } from '../ui/toast.js';
import { LocationManager, formatLocationLabel } from './locations.js';

class AIModule {
    constructor() {
        this.engine = null;
        this.useWebLLM = false;
        this.history = [];
    }

    init() {
        this.bindUI();
        console.log('[AI] Ready');
    }

    bindUI() {
        const sendBtn = document.getElementById('aiSendBtn');
        const input = document.getElementById('aiInput');
        const voiceBtn = document.getElementById('aiVoiceBtn');

        this.bindChatInput(input, sendBtn);
        if (voiceBtn) this.wireVoice(voiceBtn);

        const widget = document.getElementById('aiWidget');
        const panel = document.getElementById('aiWidgetPanel');
        const toggle = document.getElementById('aiWidgetToggle');
        const close = document.getElementById('aiWidgetClose');
        const widgetInput = document.getElementById('aiWidgetInput');
        const widgetSend = document.getElementById('aiWidgetSendBtn');
        this.bindChatInput(widgetInput, widgetSend);

        if (widget && panel && toggle) {
            const setOpen = (open, restoreFocus = false) => {
                panel.hidden = !open;
                toggle.setAttribute('aria-expanded', String(open));
                toggle.setAttribute('aria-label', open ? 'Close AI assistant' : 'Open AI assistant');
                widget.classList.toggle('is-open', open);
                if (open) widgetInput?.focus();
                else if (restoreFocus) toggle.focus();
            };

            toggle.addEventListener('click', () => setOpen(panel.hidden));
            close?.addEventListener('click', () => setOpen(false, true));
            widget.addEventListener('click', (event) => {
                if (event.target.closest('[data-nav]')) setOpen(false);
            });
            document.addEventListener('click', (event) => {
                if (!panel.hidden && !widget.contains(event.target)) setOpen(false);
            });
            document.addEventListener('keydown', (event) => {
                if (event.key === 'Escape' && !panel.hidden) setOpen(false, true);
            });
        }

        // Suggestion chips
        document.querySelectorAll('.ai-suggest-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const q = btn.dataset.q;
                if (q && input) {
                    input.value = q;
                    this.handleSend();
                }
            });
        });
    }

    bindChatInput(input, sendBtn) {
        if (sendBtn && input) sendBtn.addEventListener('click', () => this.handleSend(input));
        if (input) input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                this.handleSend(input);
            }
        });
    }

    wireVoice(btn) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            btn.style.display = 'none';
            return;
        }
        const recog = new SpeechRecognition();
        recog.continuous = false;
        recog.interimResults = false;
        recog.lang = Storage.get(CONFIG.STORAGE_KEYS.LANGUAGE, 'en');

        btn.addEventListener('click', () => {
            try { recog.start(); btn.classList.add('listening'); }
            catch (err) { /* already started */ }
        });

        recog.onresult = (e) => {
            const text = e.results[0][0].transcript;
            const input = document.getElementById('aiInput');
            if (input) input.value = text;
            btn.classList.remove('listening');
            this.handleSend();
        };

        recog.onerror = () => btn.classList.remove('listening');
        recog.onend = () => btn.classList.remove('listening');
    }

    async handleSend(input = document.getElementById('aiInput')) {
        if (!input) return;
        const text = input.value.trim();
        if (!text) return;

        input.value = '';
        this.addMessage('user', text);
        this.history.push({ role: 'user', content: text });

        const thinking = this.addMessage('bot', 'Thinking...', true);

        try {
            const reply = await this.query(text);
            thinking.remove();
            this.addMessage('bot', reply);
            this.history.push({ role: 'assistant', content: reply });
        } catch (err) {
            thinking.remove();
            console.error('[AI] Error:', err);
            this.addMessage('bot', `Sorry, I couldn't respond: ${err.message}`, false, true);
        }
    }

    async query(userText) {
        const configuredKey = getApiKey('GROQ');
        const apiKey = typeof configuredKey === 'string' ? configuredKey.trim() : '';
        if (!apiKey) {
            throw new Error('No Groq API key configured. Add it in Settings to use the AI assistant.');
        }
        if (!/^[\x20-\x7E]+$/.test(apiKey)) {
            throw new Error('The saved Groq API key contains invalid characters. Check the key in Settings.');
        }

        const context = this.buildContext();
        const systemPrompt = `You are EmmiDev's AI assistant: professional, warm, clear, and useful. Help with the app's weather, forecast, farming, health, travel, and location features, and also answer general knowledge questions, explain concepts, help with writing, and brainstorm when asked. Do not force unrelated questions back to weather.

Use this app data when it is relevant. It is the only live weather data available to you:
${context}

Give a direct answer first, then practical detail. Be concise by default, but provide a fuller explanation, steps, or examples when the user asks. Use clear formatting when it helps. Never invent current weather, forecasts, or other live data; distinguish known facts from estimates and say when information is missing or may be out of date. For farming, tailor advice to the crop and conditions provided, and ask for key missing details when necessary. For health questions, offer general information rather than a diagnosis, note important risks, and recommend urgent professional care for emergencies. Do not claim to control app features or access personal information that is not included in the conversation or app data.`;

        const messages = [
            { role: 'system', content: systemPrompt },
            ...this.history.slice(-8)
        ];

        const res = await fetch(`${CONFIG.GROQ_BASE}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: CONFIG.GROQ_MODEL,
                messages,
                temperature: 0.7,
                max_tokens: 700
            })
        });

        if (!res.ok) {
            const errText = await res.text();
            if (res.status === 404) {
                throw new Error(`Groq could not access model "${CONFIG.GROQ_MODEL}". Check that your Groq account/key has access to this model, then try again. Details: ${errText.substring(0, 200)}`);
            }
            throw new Error(`Groq API ${res.status}: ${errText.substring(0, 200)}`);
        }

        const data = await res.json();
        return data.choices?.[0]?.message?.content?.trim() || 'No response.';
    }

    buildContext() {
        const w = AppState.get('currentWeather');
        const loc = LocationManager.getActive();
        if (!w) return 'No current weather data loaded.';

        const cur = w.current;
        const today = w.daily;
        const lines = [
            `Location: ${formatLocationLabel(loc) || 'Unknown'}`,
            `Temperature: ${Math.round(cur.temperature_2m)}°C (feels like ${Math.round(cur.apparent_temperature)}°C)`,
            `Condition: ${cur.weather_code} code`,
            `Humidity: ${Math.round(cur.relative_humidity_2m)}%`,
            `Wind: ${cur.wind_speed_10m} km/h`,
            `Cloud cover: ${cur.cloud_cover}%`,
            `Pressure: ${cur.pressure_msl} hPa`,
            `Today high: ${Math.round(today.temperature_2m_max[0])}°C, low: ${Math.round(today.temperature_2m_min[0])}°C`,
            `Rain today: ${today.precipitation_sum?.[0] ?? 0} mm`,
            `UV index: ${today.uv_index_max?.[0] ?? 'N/A'}`
        ];
        return lines.join('\n');
    }

    addMessage(role, text, isLoading = false, isError = false) {
        const elements = [];
        document.querySelectorAll('.ai-messages').forEach(container => {
            const el = document.createElement('div');
            el.className = `ai-msg ai-msg-${role}${isError ? ' ai-msg-error' : ''}`;

            if (role === 'bot') {
                el.innerHTML = `
                    <div class="ai-avatar"><i class="fas fa-robot"></i></div>
                    <div class="ai-bubble">${this.esc(text)}${isLoading ? '<span class="ai-typing"><span></span><span></span><span></span></span>' : ''}</div>
                `;
            } else {
                el.innerHTML = `
                    <div class="ai-bubble">${this.esc(text)}</div>
                    <div class="ai-avatar"><i class="fas fa-user"></i></div>
                `;
            }

            container.appendChild(el);
            container.scrollTop = container.scrollHeight;
            elements.push(el);
        });

        return {
            remove: () => elements.forEach(el => el.remove()),
            elements
        };
    }

    esc(str) {
        return String(str || '').replace(/[&<>"']/g, m => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[m]);
    }
}

export const AI = new AIModule();
