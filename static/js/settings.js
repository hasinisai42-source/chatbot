/**
 * Handles the settings modal, tabs, form inputs, and communication with the settings API.
 */

const SettingsManager = {
    settings: {},

    init() {
        this.bindEvents();
        this.loadSettings();
    },

    bindEvents() {
        // Modal toggling
        const settingsBtn = document.getElementById('settingsBtn');
        const settingsCloseBtn = document.getElementById('settingsCloseBtn');
        const settingsCancelBtn = document.getElementById('settingsCancelBtn');
        const settingsOverlay = document.getElementById('settingsOverlay');
        const settingsSaveBtn = document.getElementById('settingsSaveBtn');

        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => this.openModal());
        }

        const closeElements = [settingsCloseBtn, settingsCancelBtn, settingsOverlay];
        closeElements.forEach(el => {
            if (el) {
                el.addEventListener('click', (e) => {
                    if (e.target === el || el !== settingsOverlay) {
                        this.closeModal();
                    }
                });
            }
        });

        // Settings Tabs switching
        const tabs = document.querySelectorAll('.settings-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                // Deactivate all tabs & panels
                tabs.forEach(t => t.classList.remove('active'));
                document.querySelectorAll('.settings-panel').forEach(p => p.classList.remove('active'));

                // Activate clicked tab and panel
                tab.classList.add('active');
                const panelId = `tab-${tab.dataset.tab}`;
                const panel = document.getElementById(panelId);
                if (panel) {
                    panel.classList.add('active');
                }

                // If switching to analytics tab, refresh analytics
                if (tab.dataset.tab === 'analytics') {
                    this.loadAnalytics();
                }
            });
        });

        // API Key Visibility Toggle
        const toggleApiKeyVis = document.getElementById('toggleApiKeyVis');
        const settingApiKey = document.getElementById('settingApiKey');
        if (toggleApiKeyVis && settingApiKey) {
            toggleApiKeyVis.addEventListener('click', () => {
                const isPassword = settingApiKey.type === 'password';
                settingApiKey.type = isPassword ? 'text' : 'password';
                toggleApiKeyVis.querySelector('svg').style.stroke = isPassword ? '#7c3aed' : 'currentColor';
            });
        }

        // Model Select change (show custom model input if "custom")
        const settingModel = document.getElementById('settingModel');
        const settingCustomModel = document.getElementById('settingCustomModel');
        if (settingModel && settingCustomModel) {
            settingModel.addEventListener('change', () => {
                settingCustomModel.style.display = settingModel.value === 'custom' ? 'block' : 'none';
            });
        }

        // Temperature Slider
        const settingTemperature = document.getElementById('settingTemperature');
        const tempValue = document.getElementById('tempValue');
        if (settingTemperature && tempValue) {
            settingTemperature.addEventListener('input', () => {
                tempValue.textContent = settingTemperature.value;
            });
        }

        // Max Tokens Slider
        const settingMaxTokens = document.getElementById('settingMaxTokens');
        const tokensValue = document.getElementById('tokensValue');
        if (settingMaxTokens && tokensValue) {
            settingMaxTokens.addEventListener('input', () => {
                tokensValue.textContent = settingMaxTokens.value;
            });
        }

        // System Prompt Presets
        const presetBtns = document.querySelectorAll('.preset-btn');
        const settingSystemPrompt = document.getElementById('settingSystemPrompt');
        const presets = {
            default: "You are a helpful, accurate, and knowledgeable AI assistant. Answer questions clearly and cite sources when available. If you're unsure about something, clearly state your limitations instead of guessing.",
            concise: "You are a direct, concise AI assistant. Provide short, bulleted, straight-to-the-point answers with minimal conversational filler.",
            creative: "You are a highly creative, expressive, and engaging AI storyteller and assistant. Use vivid descriptions and explore unique angles.",
            academic: "You are an academic research assistant. Provide highly detailed, authoritative, structured explanations with rigorous language and source references where appropriate."
        };

        presetBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const type = btn.dataset.preset;
                if (settingSystemPrompt && presets[type]) {
                    settingSystemPrompt.value = presets[type];
                }
            });
        });

        // Save Button
        if (settingsSaveBtn) {
            settingsSaveBtn.addEventListener('click', () => this.saveSettings());
        }

        // Clear All Data
        const clearAllDataBtn = document.getElementById('clearAllDataBtn');
        if (clearAllDataBtn) {
            clearAllDataBtn.addEventListener('click', () => this.clearAllData());
        }
    },

    openModal() {
        const settingsOverlay = document.getElementById('settingsOverlay');
        if (settingsOverlay) {
            settingsOverlay.style.display = 'flex';
            this.loadSettings(); // refresh from backend
        }
    },

    closeModal() {
        const settingsOverlay = document.getElementById('settingsOverlay');
        if (settingsOverlay) {
            settingsOverlay.style.display = 'none';
        }
    },

    /**
     * Fetch settings from Flask backend and fill out inputs
     */
    async loadSettings() {
        try {
            const res = await fetch('/api/settings');
            if (!res.ok) throw new Error('Failed to load settings');
            const data = await res.json();
            this.settings = data;

            // Apply theme (initial or updated)
            this.applyTheme(data.theme || 'dark');

            // Set general settings inputs
            const settingTheme = document.getElementById('settingTheme');
            if (settingTheme) {
                settingTheme.checked = (data.theme !== 'light');
            }

            const settingVoice = document.getElementById('settingVoice');
            if (settingVoice) {
                settingVoice.checked = (data.voice_enabled === 'true');
            }

            const settingTTS = document.getElementById('settingTTS');
            if (settingTTS) {
                settingTTS.checked = (data.tts_enabled === 'true');
                if (window.VoiceManager) {
                    window.VoiceManager.setTTS(data.tts_enabled === 'true');
                }
            }

            const settingVoiceName = document.getElementById('settingVoiceName');
            if (settingVoiceName) {
                settingVoiceName.value = data.voice_name || '';
            }

            // API config
            const settingApiKey = document.getElementById('settingApiKey');
            const apiKeyHint = document.getElementById('apiKeyHint');
            if (settingApiKey) {
                settingApiKey.value = ''; // Don't write raw key to input, keep blank
                settingApiKey.placeholder = data.api_key_masked ? '••••••••••••' + data.api_key_masked.slice(-4) : 'gsk_...';
                if (apiKeyHint) {
                    apiKeyHint.textContent = data.api_key_masked ? 'API key is configured. Leave blank to keep existing.' : 'No API key configured. Uses .env if set.';
                }
            }

            const settingEndpoint = document.getElementById('settingEndpoint');
            if (settingEndpoint) {
                settingEndpoint.value = data.api_endpoint || '';
            }

            const settingModel = document.getElementById('settingModel');
            const settingCustomModel = document.getElementById('settingCustomModel');
            if (settingModel) {
                const standardModels = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'llama-3.2-90b-vision-preview', 'gemma2-9b-it', 'mixtral-8x7b-32768', 'meta-llama/llama-4-scout-17b-16e-instruct'];
                if (standardModels.includes(data.model)) {
                    settingModel.value = data.model;
                    if (settingCustomModel) settingCustomModel.style.display = 'none';
                } else {
                    settingModel.value = 'custom';
                    if (settingCustomModel) {
                        settingCustomModel.style.display = 'block';
                        settingCustomModel.value = data.model || '';
                    }
                }
            }

            // Advanced settings
            const settingTemperature = document.getElementById('settingTemperature');
            const tempValue = document.getElementById('tempValue');
            if (settingTemperature && tempValue) {
                settingTemperature.value = data.temperature || '0.7';
                tempValue.textContent = settingTemperature.value;
            }

            const settingMaxTokens = document.getElementById('settingMaxTokens');
            const tokensValue = document.getElementById('tokensValue');
            if (settingMaxTokens && tokensValue) {
                settingMaxTokens.value = data.max_tokens || '4096';
                tokensValue.textContent = settingMaxTokens.value;
            }

            const settingSystemPrompt = document.getElementById('settingSystemPrompt');
            if (settingSystemPrompt) {
                settingSystemPrompt.value = data.system_prompt || '';
            }

        } catch (e) {
            console.error('Error loading settings:', e);
            Utils.showToast('Error loading settings', 'error');
        }
    },

    /**
     * Gather settings from form, write back to API, and apply them.
     */
    async saveSettings() {
        const settingTheme = document.getElementById('settingTheme');
        const settingVoice = document.getElementById('settingVoice');
        const settingTTS = document.getElementById('settingTTS');
        const settingVoiceName = document.getElementById('settingVoiceName');
        const settingApiKey = document.getElementById('settingApiKey');
        const settingEndpoint = document.getElementById('settingEndpoint');
        const settingModel = document.getElementById('settingModel');
        const settingCustomModel = document.getElementById('settingCustomModel');
        const settingTemperature = document.getElementById('settingTemperature');
        const settingMaxTokens = document.getElementById('settingMaxTokens');
        const settingSystemPrompt = document.getElementById('settingSystemPrompt');

        const updates = {
            theme: (settingTheme && settingTheme.checked) ? 'dark' : 'light',
            voice_enabled: (settingVoice && settingVoice.checked) ? 'true' : 'false',
            tts_enabled: (settingTTS && settingTTS.checked) ? 'true' : 'false',
            voice_name: settingVoiceName ? settingVoiceName.value : '',
            api_endpoint: settingEndpoint ? settingEndpoint.value.trim() : '',
            temperature: settingTemperature ? settingTemperature.value : '0.7',
            max_tokens: settingMaxTokens ? settingMaxTokens.value : '4096',
            system_prompt: settingSystemPrompt ? settingSystemPrompt.value.trim() : '',
        };

        // Only add API key if user typed something new
        if (settingApiKey && settingApiKey.value.trim()) {
            updates.api_key = settingApiKey.value.trim();
        }

        // Determine model
        if (settingModel) {
            if (settingModel.value === 'custom') {
                updates.model = settingCustomModel ? settingCustomModel.value.trim() : 'llama-3.3-70b-versatile';
            } else {
                updates.model = settingModel.value;
            }
        }

        try {
            const res = await fetch('/api/settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updates)
            });

            if (!res.ok) throw new Error('Failed to update settings');

            Utils.showToast('Settings saved successfully', 'success');
            this.closeModal();

            // Re-apply settings visually
            this.applyTheme(updates.theme);
            if (window.VoiceManager) {
                window.VoiceManager.setTTS(updates.tts_enabled === 'true');
            }

            // Notify app to refresh defaults (headers, settings state)
            if (window.App) {
                window.App.onSettingsUpdated(updates);
            }
        } catch (e) {
            console.error('Error saving settings:', e);
            Utils.showToast('Error saving settings', 'error');
        }
    },

    /**
     * Apply dark/light theme classes and attributes
     */
    applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        const themeBtn = document.getElementById('themeToggle');
        if (themeBtn) {
            themeBtn.setAttribute('title', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
        }
    },

    /**
     * Load statistics into the Analytics tab
     */
    async loadAnalytics() {
        const statTotalConvs = document.getElementById('statTotalConvs');
        const statTotalMsgs = document.getElementById('statTotalMsgs');
        const statWikiHits = document.getElementById('statWikiHits');
        const statSearchHits = document.getElementById('statSearchHits');

        try {
            const res = await fetch('/api/analytics');
            if (!res.ok) throw new Error();
            const data = await res.json();

            if (statTotalConvs) statTotalConvs.textContent = data.total_conversations || 0;
            if (statTotalMsgs) statTotalMsgs.textContent = data.total_messages || 0;
            
            // Extract cache hits
            if (statWikiHits) {
                const wikiHits = data.cache && data.cache.wiki_cache ? data.cache.wiki_cache.hits : 0;
                statWikiHits.textContent = wikiHits;
            }
            if (statSearchHits) {
                const searchHits = data.cache && data.cache.search_cache ? data.cache.search_cache.hits : 0;
                statSearchHits.textContent = searchHits;
            }
        } catch (e) {
            console.error('Failed to load analytics', e);
        }
    },

    /**
     * Clear all user data from DB after double confirmation
     */
    async clearAllData() {
        const firstConfirm = confirm("Are you absolutely sure you want to delete all conversations, settings, and database history? This cannot be undone.");
        if (!firstConfirm) return;

        const secondConfirm = confirm("Type 'DELETE' to confirm complete data wipe:");
        if (secondConfirm !== 'DELETE') {
            Utils.showToast('Clear data cancelled', 'info');
            return;
        }

        try {
            const res = await fetch('/api/conversations/clear', {
                method: 'POST'
            });

            if (!res.ok) throw new Error('Clear request failed');

            Utils.showToast('All data has been successfully wiped', 'success');
            this.closeModal();

            // Refresh the entire page to reset state completely
            setTimeout(() => {
                window.location.reload();
            }, 1000);
        } catch (e) {
            console.error('Clear data error:', e);
            Utils.showToast('Failed to clear database data', 'error');
        }
    }
};

window.SettingsManager = SettingsManager;
