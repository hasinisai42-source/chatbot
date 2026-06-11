/**
 * App controller — entry point of the SPA.
 * Initializes modules and handles global/document-level event handlers.
 */

const App = {
    settings: {},

    async init() {
        // Initialize all modules in sequence
        if (window.MarkdownRenderer) window.MarkdownRenderer.init();
        if (window.VoiceManager) window.VoiceManager.init();
        if (window.SettingsManager) window.SettingsManager.init();
        if (window.Sidebar) window.Sidebar.init();
        if (window.ChatEngine) window.ChatEngine.init();

        this.bindGlobalEvents();
        await this.loadInitialState();
    },

    bindGlobalEvents() {
        // Global Theme Toggle (top bar button)
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }

        // Global Keyboard Shortcuts
        document.addEventListener('keydown', (e) => {
            // Ctrl + N -> New Chat
            if (e.ctrlKey && e.key.toLowerCase() === 'n') {
                e.preventDefault();
                if (window.Sidebar) {
                    window.Sidebar.createNewChat();
                }
            }

            // Escape -> Close all modals
            if (e.key === 'Escape') {
                const settingsOverlay = document.getElementById('settingsOverlay');
                const exportOverlay = document.getElementById('exportOverlay');
                const imgOverlay = document.querySelector('.img-preview-overlay');
                
                if (settingsOverlay && settingsOverlay.style.display === 'flex') {
                    if (window.SettingsManager) window.SettingsManager.closeModal();
                }
                if (exportOverlay && exportOverlay.style.display === 'flex') {
                    exportOverlay.style.display = 'none';
                }
                if (imgOverlay) {
                    imgOverlay.remove();
                }
            }
        });
    },

    /**
     * Load initial state from settings and select the most recent chat if available
     */
    async loadInitialState() {
        try {
            // Load settings
            const res = await fetch('/api/settings');
            if (!res.ok) throw new Error();
            const data = await res.json();
            this.settings = data;

            // Apply theme
            if (window.SettingsManager) {
                window.SettingsManager.applyTheme(data.theme || 'dark');
            }

            // Apply voice enabled
            if (window.VoiceManager) {
                window.VoiceManager.setTTS(data.tts_enabled === 'true');
            }

            // Automatically select most recent conversation if any exist
            if (window.Sidebar && window.Sidebar.conversations.length > 0) {
                const mostRecent = window.Sidebar.conversations[0];
                window.Sidebar.selectConversation(mostRecent.id);
            } else {
                if (window.ChatEngine) {
                    window.ChatEngine.resetToWelcomeScreen();
                }
            }

        } catch (e) {
            console.error('Failed to load initial application state', e);
        }
    },

    /**
     * Quick toggle theme from top bar button
     */
    async toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

        try {
            // Optimistic update
            if (window.SettingsManager) {
                window.SettingsManager.applyTheme(newTheme);
            }

            // Sync with Settings DB
            await fetch('/api/settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ theme: newTheme })
            });

            // Update checkbox state in settings modal if it's rendered
            const settingTheme = document.getElementById('settingTheme');
            if (settingTheme) {
                settingTheme.checked = (newTheme !== 'light');
            }
        } catch (e) {
            console.error('Error toggling theme:', e);
        }
    },

    /**
     * Callback when settings are saved/updated in settings panel
     */
    onSettingsUpdated(newSettings) {
        this.settings = { ...this.settings, ...newSettings };
        
        // Pass API key update to ChatEngine
        if (window.ChatEngine) {
            window.ChatEngine.apiKey = newSettings.api_key || '';
        }
    }
};

// Initialize app when DOMContentLoaded fires
document.addEventListener('DOMContentLoaded', () => {
    App.init();
});

window.App = App;
