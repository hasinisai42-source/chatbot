/**
 * Voice features: Speech Recognition (Voice Input) and Speech Synthesis (TTS).
 */

const VoiceManager = {
    recognition: null,
    isRecording: false,
    isMuted: true, // TTS muted by default
    currentUtterance: null,
    selectedVoice: null,

    init() {
        this.initSpeechRecognition();
        this.initSpeechSynthesis();
    },

    /**
     * Set up speech recognition
     */
    initSpeechRecognition() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn('Speech Recognition API not supported in this browser.');
            const voiceBtn = document.getElementById('voiceBtn');
            if (voiceBtn) {
                voiceBtn.style.display = 'none'; // Hide if not supported
            }
            return;
        }

        this.recognition = new SpeechRecognition();
        this.recognition.continuous = false;
        this.recognition.interimResults = false;
        this.recognition.lang = 'en-US';

        this.recognition.onstart = () => {
            this.isRecording = true;
            this.updateVoiceButtonState(true);
            Utils.showToast('Listening...', 'info');
        };

        this.recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            this.isRecording = false;
            this.updateVoiceButtonState(false);
            if (event.error !== 'no-speech') {
                Utils.showToast(`Voice error: ${event.error}`, 'error');
            }
        };

        this.recognition.onend = () => {
            this.isRecording = false;
            this.updateVoiceButtonState(false);
        };

        this.recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            const inputField = document.getElementById('messageInput');
            if (inputField && transcript) {
                const currentText = inputField.value.trim();
                inputField.value = currentText ? `${currentText} ${transcript}` : transcript;
                
                // Adjust height of textarea
                inputField.dispatchEvent(new Event('input', { bubbles: true }));

                // Auto-submit if configured in settings (default auto-submit to false)
                const autoSubmit = false; // Can be setting
                if (autoSubmit) {
                    const sendBtn = document.getElementById('sendBtn');
                    if (sendBtn && !sendBtn.disabled) {
                        sendBtn.click();
                    }
                }
            }
        };
    },

    /**
     * Set up speech synthesis (TTS)
     */
    initSpeechSynthesis() {
        if (!window.speechSynthesis) {
            console.warn('Speech Synthesis API not supported in this browser.');
            return;
        }

        // Populate voices dropdown in Settings when voices load
        const loadVoices = () => {
            const voices = window.speechSynthesis.getVoices();
            const voiceSelect = document.getElementById('settingVoiceName');
            if (voiceSelect) {
                voiceSelect.innerHTML = '<option value="">System Default</option>';
                voices.forEach(voice => {
                    const option = document.createElement('option');
                    option.value = voice.name;
                    option.textContent = `${voice.name} (${voice.lang})`;
                    voiceSelect.appendChild(option);
                });
            }
        };

        loadVoices();
        if (window.speechSynthesis.onvoiceschanged !== undefined) {
            window.speechSynthesis.onvoiceschanged = loadVoices;
        }
    },

    /**
     * Toggle voice recording (start/stop listening)
     */
    toggleRecording() {
        if (!this.recognition) {
            Utils.showToast('Voice input is not supported in this browser.', 'warning');
            return;
        }

        if (this.isRecording) {
            this.recognition.stop();
        } else {
            // Stop any ongoing TTS before speaking/listening
            this.stopSpeaking();
            try {
                this.recognition.start();
            } catch (e) {
                console.error('Recognition start error:', e);
            }
        }
    },

    /**
     * Update UI button state for microphone
     * @param {boolean} active 
     */
    updateVoiceButtonState(active) {
        const voiceBtn = document.getElementById('voiceBtn');
        if (!voiceBtn) return;

        if (active) {
            voiceBtn.classList.add('recording');
            voiceBtn.setAttribute('title', 'Stop listening');
            voiceBtn.innerHTML = `
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="red" stroke-width="2" class="pulse">
                    <circle cx="12" cy="12" r="10"/>
                    <circle cx="12" cy="12" r="3" fill="red"/>
                </svg>
            `;
        } else {
            voiceBtn.classList.remove('recording');
            voiceBtn.setAttribute('title', 'Voice input');
            voiceBtn.innerHTML = `
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                    <line x1="12" y1="19" x2="12" y2="23"/>
                    <line x1="8" y1="23" x2="16" y2="23"/>
                </svg>
            `;
        }
    },

    /**
     * Read text aloud using SpeechSynthesis
     * @param {string} text 
     */
    speak(text) {
        if (!window.speechSynthesis || this.isMuted) return;

        this.stopSpeaking();

        // Strip HTML / Markdown tags for cleaner reading
        const plainText = text.replace(/<[^>]*>/g, '') // remove HTML tags
            .replace(/```[\s\S]*?```/g, '[Code Block]') // skip code blocks
            .replace(/`([^`]+)`/g, '$1') // clean inline code
            .trim();

        if (!plainText) return;

        this.currentUtterance = new SpeechSynthesisUtterance(plainText);
        
        // Apply voice setting if selected
        const voiceSelect = document.getElementById('settingVoiceName');
        if (voiceSelect && voiceSelect.value) {
            const voices = window.speechSynthesis.getVoices();
            const voice = voices.find(v => v.name === voiceSelect.value);
            if (voice) {
                this.currentUtterance.voice = voice;
            }
        }

        window.speechSynthesis.speak(this.currentUtterance);
    },

    /**
     * Stop ongoing speech synthesis
     */
    stopSpeaking() {
        if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
    },

    /**
     * Set TTS state
     * @param {boolean} enable 
     */
    setTTS(enable) {
        this.isMuted = !enable;
        if (this.isMuted) {
            this.stopSpeaking();
        }
    }
};

window.VoiceManager = VoiceManager;
