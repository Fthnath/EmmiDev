/**
 * EmmiDev Weather — Settings Module
 * Language, theme, units, API keys
 */

import { CONFIG, getApiKey, setApiKey } from '../config.js';
import { Storage } from '../core/storage.js';
import { Bus, Events } from '../core/events.js';
import { i18n } from './i18n.js';
import { $ } from '../utils/dom.js';
import { Toast } from './toast.js';

export const Settings = {
    init() {
        this.render();
        this.bindEvents();
    },
    
    render() {
        // Settings are rendered in HTML; this just wires them up
        this.applyStoredSettings();
    },
    
    applyStoredSettings() {
        // Language
        const langSelect = $('#languageSelect');
        if (langSelect) {
            const langs = i18n.getAvailableLanguages();
            langSelect.innerHTML = langs.map(l =>
                `<option value="${l.code}">${l.flag} ${l.nativeName}</option>`
            ).join('');
            langSelect.value = Storage.get(CONFIG.STORAGE_KEYS.LANGUAGE) || CONFIG.DEFAULT_LANGUAGE;
        }
        
        // Theme
        const theme = Storage.get(CONFIG.STORAGE_KEYS.THEME) || CONFIG.DEFAULT_THEME;
        document.documentElement.setAttribute('data-theme', theme);
        
        // Units
        const units = Storage.get(CONFIG.STORAGE_KEYS.UNITS) || CONFIG.DEFAULT_UNITS;
        document.documentElement.setAttribute('data-units', units);
    },
    
    bindEvents() {
        // Language switch
        const langSelect = $('#languageSelect');
        if (langSelect) {
            langSelect.addEventListener('change', (e) => {
                i18n.setLanguage(e.target.value);
            });
        }
        
        // Theme switch
        const themeSelect = $('#themeSelect');
        if (themeSelect) {
            themeSelect.addEventListener('change', (e) => {
                const v = e.target.value;
                Storage.set(CONFIG.STORAGE_KEYS.THEME, v);
                document.documentElement.setAttribute('data-theme', v);
                Bus.emit(Events.THEME_CHANGED, v);
            });
        }
        
        // Units switch
        const unitsSelect = $('#unitsSelect');
        if (unitsSelect) {
            unitsSelect.addEventListener('change', (e) => {
                const v = e.target.value;
                Storage.set(CONFIG.STORAGE_KEYS.UNITS, v);
                document.documentElement.setAttribute('data-units', v);
                Bus.emit(Events.UNITS_CHANGED, v);
            });
        }

        const groqKeyInput = $('#groqKeyInput');
        const groqKeySaveBtn = $('#groqKeySaveBtn');
        if (groqKeySaveBtn && groqKeyInput) {
            groqKeySaveBtn.addEventListener('click', () => {
                const value = groqKeyInput.value.trim();
                if (!value) {
                    Toast.warning('Enter a Groq API key before saving.');
                    return;
                }
                if (!setApiKey('GROQ', value)) {
                    Toast.error('Could not save the Groq API key in this browser.');
                    return;
                }
                groqKeyInput.value = '';
                Bus.emit(Events.API_KEY_CHANGED);
                Toast.success('Groq API key saved.');
            });
        }

        const groqKeyClearBtn = $('#groqKeyClearBtn');
        if (groqKeyClearBtn) {
            groqKeyClearBtn.addEventListener('click', () => {
                if (!Storage.remove(CONFIG.STORAGE_KEYS.GROQ_KEY)) {
                    Toast.error('Could not clear the saved Groq API key.');
                    return;
                }
                if (groqKeyInput) groqKeyInput.value = '';
                Bus.emit(Events.API_KEY_CHANGED);
                Toast.success(getApiKey('GROQ')
                    ? 'Saved Groq API key cleared. The configured default key is still available.'
                    : 'Groq API key cleared.');
            });
        }
        
        // Clear data
        const clearBtn = $('#clearDataBtn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                if (confirm('This will erase all saved data. Continue?')) {
                    Storage.clear();
                    location.reload();
                }
            });
        }
    }
};
