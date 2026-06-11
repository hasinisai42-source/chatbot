/**
 * Chat engine module — handles message streaming, attachments, rendering, and citations.
 */

const ChatEngine = {
    conversationId: null,
    messages: [],
    uploadedAttachments: [],
    isGenerating: false,
    apiKey: '', // Dynamically retrieved or saved

    init() {
        this.bindEvents();
        this.resetToWelcomeScreen();
    },

    bindEvents() {
        const messageInput = document.getElementById('messageInput');
        const sendBtn = document.getElementById('sendBtn');
        const attachBtn = document.getElementById('attachBtn');
        const fileInput = document.getElementById('fileInput');
        const voiceBtn = document.getElementById('voiceBtn');
        const exportBtn = document.getElementById('exportBtn');
        const exportOverlay = document.getElementById('exportOverlay');
        const exportCloseBtn = document.getElementById('exportCloseBtn');
        const exportTxt = document.getElementById('exportTxt');
        const exportPdf = document.getElementById('exportPdf');

        // Input textarea auto-grow
        if (messageInput) {
            messageInput.addEventListener('input', () => {
                messageInput.style.height = 'auto';
                const newHeight = Math.min(messageInput.scrollHeight, 200);
                messageInput.style.height = `${newHeight}px`;
                
                if (sendBtn) {
                    sendBtn.disabled = !messageInput.value.trim() && this.uploadedAttachments.length === 0;
                }
            });

            // Handle Enter key (Shift+Enter for new line)
            messageInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    this.sendMessage();
                }
            });
        }

        // Send message button
        if (sendBtn) {
            sendBtn.addEventListener('click', () => this.sendMessage());
        }

        // Suggestion cards
        const suggestionCards = document.querySelectorAll('.suggestion-card');
        suggestionCards.forEach(card => {
            card.addEventListener('click', () => {
                const promptText = card.dataset.prompt;
                if (messageInput && promptText) {
                    messageInput.value = promptText;
                    messageInput.dispatchEvent(new Event('input'));
                    this.sendMessage();
                }
            });
        });

        // Attachments
        if (attachBtn && fileInput) {
            attachBtn.addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', (e) => this.handleFileSelection(e));
        }

        // Voice Input Toggle
        if (voiceBtn) {
            voiceBtn.addEventListener('click', () => {
                if (window.VoiceManager) {
                    window.VoiceManager.toggleRecording();
                }
            });
        }

        // Export Modals
        if (exportBtn && exportOverlay) {
            exportBtn.addEventListener('click', () => {
                if (this.messages.length === 0) {
                    Utils.showToast('No messages in active chat to export', 'warning');
                    return;
                }
                exportOverlay.style.display = 'flex';
            });
        }

        if (exportCloseBtn && exportOverlay) {
            exportCloseBtn.addEventListener('click', () => {
                exportOverlay.style.display = 'none';
            });
            exportOverlay.addEventListener('click', (e) => {
                if (e.target === exportOverlay) exportOverlay.style.display = 'none';
            });
        }

        if (exportTxt && exportPdf) {
            exportTxt.addEventListener('click', () => {
                const title = document.getElementById('topBarTitle').textContent;
                window.ChatExporter.exportAsTxt(title, this.messages);
                exportOverlay.style.display = 'none';
            });

            exportPdf.addEventListener('click', () => {
                const title = document.getElementById('topBarTitle').textContent;
                window.ChatExporter.exportAsPdf(title, this.messages);
                exportOverlay.style.display = 'none';
            });
        }
    },

    /**
     * Reset main chat screen to welcome view
     */
    resetToWelcomeScreen() {
        this.conversationId = null;
        this.messages = [];
        this.uploadedAttachments = [];
        this.renderAttachments();
        
        const welcomeScreen = document.getElementById('welcomeScreen');
        const messagesContainer = document.getElementById('messagesContainer');
        const topBarTitle = document.getElementById('topBarTitle');

        if (welcomeScreen) welcomeScreen.style.display = 'flex';
        if (messagesContainer) {
            messagesContainer.innerHTML = '';
            messagesContainer.style.display = 'none';
        }
        if (topBarTitle) topBarTitle.textContent = 'New Chat';
        
        const messageInput = document.getElementById('messageInput');
        if (messageInput) {
            messageInput.value = '';
            messageInput.style.height = 'auto';
        }
        
        const sendBtn = document.getElementById('sendBtn');
        if (sendBtn) sendBtn.disabled = true;
    },

    /**
     * Fetch all messages for a specific conversation from backend and render them
     * @param {string} convId 
     */
    async loadConversation(convId) {
        this.conversationId = convId;
        this.uploadedAttachments = [];
        this.renderAttachments();

        try {
            const res = await fetch(`/api/conversations/${convId}`);
            if (!res.ok) throw new Error('Failed to fetch conversation messages');
            
            const data = await res.json();
            
            // Set top title
            const topBarTitle = document.getElementById('topBarTitle');
            if (topBarTitle) topBarTitle.textContent = data.title;

            // Hide welcome screen, show messages container
            const welcomeScreen = document.getElementById('welcomeScreen');
            const messagesContainer = document.getElementById('messagesContainer');
            
            if (welcomeScreen) welcomeScreen.style.display = 'none';
            if (messagesContainer) {
                messagesContainer.style.display = 'flex';
                messagesContainer.innerHTML = '';
            }

            this.messages = data.messages || [];
            
            this.messages.forEach(msg => {
                this.renderMessageInDom(msg);
            });

            this.scrollToBottom(true);
        } catch (e) {
            console.error(e);
            Utils.showToast('Failed to load chat history', 'error');
        }
    },

    /**
     * Handle user select file attachment
     */
    async handleFileSelection(e) {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const formData = new FormData();
            formData.append('file', file);

            Utils.showToast(`Uploading ${file.name}...`, 'info');

            try {
                const res = await fetch('/api/upload', {
                    method: 'POST',
                    body: formData
                });

                if (!res.ok) {
                    const err = await res.json();
                    throw new Error(err.error || 'Upload failed');
                }

                const result = await res.json();
                this.uploadedAttachments.push(result);
                this.renderAttachments();

                // Enable send button
                const sendBtn = document.getElementById('sendBtn');
                if (sendBtn) sendBtn.disabled = false;

                Utils.showToast('File uploaded successfully', 'success');
            } catch (err) {
                console.error(err);
                Utils.showToast(`Upload failed: ${err.message}`, 'error');
            }
        }

        // Reset file input
        e.target.value = '';
    },

    /**
     * Render the attached files lists as tags/chips
     */
    renderAttachments() {
        const container = document.getElementById('inputAttachments');
        if (!container) return;

        container.innerHTML = '';

        if (this.uploadedAttachments.length === 0) {
            container.style.display = 'none';
            return;
        }

        container.style.display = 'flex';

        this.uploadedAttachments.forEach((att, idx) => {
            const chip = document.createElement('div');
            chip.className = 'attachment-chip';
            
            const isImage = att.type === 'image';
            let iconMarkup = '';

            if (isImage) {
                iconMarkup = `<img src="data:${att.mime};base64,${att.base64}" class="attachment-chip-img">`;
            } else {
                iconMarkup = `
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                        <polyline points="14 2 14 8 20 8"/>
                    </svg>
                `;
            }

            chip.innerHTML = `
                ${iconMarkup}
                <span class="attachment-chip-name" title="${att.filename}">${att.filename}</span>
                <button class="attachment-chip-remove" title="Remove attachment">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            `;

            chip.querySelector('.attachment-chip-remove').addEventListener('click', () => {
                this.uploadedAttachments.splice(idx, 1);
                this.renderAttachments();
                
                // Recalculate send button state
                const messageInput = document.getElementById('messageInput');
                const sendBtn = document.getElementById('sendBtn');
                if (sendBtn && messageInput) {
                    sendBtn.disabled = !messageInput.value.trim() && this.uploadedAttachments.length === 0;
                }
            });

            container.appendChild(chip);
        });
    },

    /**
     * Send user message and stream assistant response
     */
    async sendMessage() {
        if (this.isGenerating) return;

        const messageInput = document.getElementById('messageInput');
        if (!messageInput) return;

        const text = messageInput.value.trim();
        const attachments = [...this.uploadedAttachments];

        if (!text && attachments.length === 0) return;

        // Clear input and attachments visually
        messageInput.value = '';
        messageInput.style.height = 'auto';
        this.uploadedAttachments = [];
        this.renderAttachments();
        
        const sendBtn = document.getElementById('sendBtn');
        if (sendBtn) sendBtn.disabled = true;

        // Hide welcome screen if visible
        const welcomeScreen = document.getElementById('welcomeScreen');
        const messagesContainer = document.getElementById('messagesContainer');
        if (welcomeScreen) welcomeScreen.style.display = 'none';
        if (messagesContainer) messagesContainer.style.display = 'flex';

        // Save locally to display
        const userMsg = {
            id: Utils.uuidv4(),
            role: 'user',
            content: text,
            attachments: attachments,
            created_at: new Date().toISOString()
        };

        this.messages.push(userMsg);
        this.renderMessageInDom(userMsg);
        this.scrollToBottom();

        // Start generator streaming state
        this.isGenerating = true;
        this.showTypingIndicator(true);

        let streamUrl = '/api/chat';
        let streamBody = {
            message: text,
            attachments: attachments
        };

        if (this.conversationId) {
            streamBody.conversation_id = this.conversationId;
        }

        try {
            const res = await fetch(streamUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-API-Key': this.apiKey
                },
                body: JSON.stringify(streamBody)
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.error || 'Server error');
            }

            this.showTypingIndicator(false);

            // Create temporary assistant message block in DOM
            const assistantMsgId = Utils.uuidv4();
            const assistantMsg = {
                id: assistantMsgId,
                role: 'assistant',
                content: '',
                sources: [],
                created_at: new Date().toISOString()
            };

            this.messages.push(assistantMsg);
            const messageEl = this.renderMessageInDom(assistantMsg);
            const contentEl = messageEl.querySelector('.message-markdown');

            // Set up stream reading
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let responseText = '';
            let sources = [];
            let buffer = '';

            while (true) {
                const { value, done } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop(); // keep last incomplete line in buffer

                for (const line of lines) {
                    const cleanLine = line.trim();
                    if (!cleanLine) continue;

                    if (cleanLine.startsWith('data: ')) {
                        try {
                            const data = JSON.parse(cleanLine.slice(6));
                            
                            if (data.type === 'chunk') {
                                responseText += data.content;
                                assistantMsg.content = responseText;
                                contentEl.innerHTML = MarkdownRenderer.render(responseText);
                                this.scrollToBottom();
                            } else if (data.type === 'sources') {
                                sources = data.sources;
                                assistantMsg.sources = sources;
                                this.renderSources(messageEl, sources);
                                this.scrollToBottom();
                            } else if (data.type === 'title') {
                                // Update sidebar titles and top header
                                const topBarTitle = document.getElementById('topBarTitle');
                                if (topBarTitle && !this.conversationId) {
                                    topBarTitle.textContent = data.title;
                                }
                                if (window.Sidebar) {
                                    window.Sidebar.loadConversations();
                                }
                            } else if (data.type === 'done') {
                                if (data.conversation_id) {
                                    this.conversationId = data.conversation_id;
                                    if (window.Sidebar) {
                                        window.Sidebar.activeConversationId = data.conversation_id;
                                    }
                                }
                            } else if (data.type === 'error') {
                                throw new Error(data.message);
                            }
                        } catch (err) {
                            console.error('Error parsing SSE data:', err, cleanLine);
                        }
                    }
                }
            }

            // Speak response if TTS enabled
            if (window.VoiceManager) {
                window.VoiceManager.speak(responseText);
            }

            // Re-render final block to add copy/regenerate button properly
            this.updateAssistantActionButtons(messageEl, assistantMsg);

        } catch (e) {
            console.error('Streaming error:', e);
            this.showTypingIndicator(false);
            
            // Render error bubble
            const errorMsg = {
                id: Utils.uuidv4(),
                role: 'assistant',
                content: `⚠️ **Error:** ${e.message || 'Something went wrong. Please check your API key and connection.'}`,
                created_at: new Date().toISOString()
            };
            this.renderMessageInDom(errorMsg);
            this.scrollToBottom();
        } finally {
            this.isGenerating = false;
        }
    },

    /**
     * Trigger last message regeneration
     */
    async regenerateResponse(messageDOM, msgObj) {
        if (this.isGenerating || !this.conversationId) return;

        const firstConfirm = confirm('Regenerate response? This will delete the last answer.');
        if (!firstConfirm) return;

        // Visual clean up: delete all messages after the user message from DOM & state
        const idx = this.messages.findIndex(m => m.id === msgObj.id);
        if (idx !== -1) {
            this.messages.splice(idx); // removes this response and anything after
        }

        // Delete from DOM
        messageDOM.remove();

        this.isGenerating = true;
        this.showTypingIndicator(true);

        try {
            const res = await fetch('/api/chat/regenerate', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-API-Key': this.apiKey
                },
                body: JSON.stringify({ conversation_id: this.conversationId })
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.error || 'Server error');
            }

            this.showTypingIndicator(false);

            // Create new assistant block
            const assistantMsgId = Utils.uuidv4();
            const assistantMsg = {
                id: assistantMsgId,
                role: 'assistant',
                content: '',
                sources: [],
                created_at: new Date().toISOString()
            };

            this.messages.push(assistantMsg);
            const messageEl = this.renderMessageInDom(assistantMsg);
            const contentEl = messageEl.querySelector('.message-markdown');

            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let responseText = '';
            let sources = [];
            let buffer = '';

            while (true) {
                const { value, done } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop();

                for (const line of lines) {
                    const cleanLine = line.trim();
                    if (!cleanLine) continue;

                    if (cleanLine.startsWith('data: ')) {
                        const data = JSON.parse(cleanLine.slice(6));
                        
                        if (data.type === 'chunk') {
                            responseText += data.content;
                            assistantMsg.content = responseText;
                            contentEl.innerHTML = MarkdownRenderer.render(responseText);
                            this.scrollToBottom();
                        } else if (data.type === 'sources') {
                            sources = data.sources;
                            assistantMsg.sources = sources;
                            this.renderSources(messageEl, sources);
                            this.scrollToBottom();
                        } else if (data.type === 'error') {
                            throw new Error(data.message);
                        }
                    }
                }
            }

            if (window.VoiceManager) {
                window.VoiceManager.speak(responseText);
            }

            this.updateAssistantActionButtons(messageEl, assistantMsg);
        } catch (e) {
            console.error('Regeneration error:', e);
            this.showTypingIndicator(false);
            Utils.showToast(`Regeneration failed: ${e.message}`, 'error');
        } finally {
            this.isGenerating = false;
        }
    },

    /**
     * Show/Hide typing dots indicator
     */
    showTypingIndicator(show) {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) {
            indicator.style.display = show ? 'flex' : 'none';
        }
    },

    /**
     * Create message block and render it in DOM
     */
    renderMessageInDom(msg) {
        const container = document.getElementById('messagesContainer');
        if (!container) return null;

        const messageEl = document.createElement('div');
        messageEl.className = `message message-${msg.role}`;
        messageEl.dataset.id = msg.id;

        const isUser = msg.role === 'user';
        let avatarMarkup = '';

        if (isUser) {
            avatarMarkup = `
                <div class="message-avatar">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                </div>
            `;
        } else {
            avatarMarkup = `
                <div class="message-avatar">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="url(#msgCardGrad)" stroke-width="2"><defs><linearGradient id="msgCardGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#7c3aed"/><stop offset="100%" stop-color="#06b6d4"/></linearGradient></defs><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
                </div>
            `;
        }

        // Render attachments markup
        let attachmentsMarkup = '';
        if (msg.attachments && msg.attachments.length > 0) {
            attachmentsMarkup = '<div class="message-attachments">';
            msg.attachments.forEach(att => {
                const isImage = att.type === 'image';
                if (isImage) {
                    attachmentsMarkup += `
                        <div class="message-attachment-image">
                            <img src="data:${att.mime};base64,${att.base64}" onclick="ChatEngine.previewImage(this.src)" class="img-preview-trigger">
                        </div>
                    `;
                } else {
                    attachmentsMarkup += `
                        <div class="message-attachment-doc" title="${att.filename}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                            <span class="doc-name">${Utils.escapeHtml(att.filename)}</span>
                            <span class="doc-preview-text">${Utils.escapeHtml(att.preview || '')}</span>
                        </div>
                    `;
                }
            });
            attachmentsMarkup += '</div>';
        }

        messageEl.innerHTML = `
            ${avatarMarkup}
            <div class="message-content">
                <div class="message-sender">${isUser ? 'You' : 'a chatbot'}</div>
                <div class="message-markdown">${MarkdownRenderer.render(msg.content)}</div>
                ${attachmentsMarkup}
                <div class="message-sources-container"></div>
                <div class="message-actions"></div>
            </div>
        `;

        container.appendChild(messageEl);

        // Sources and buttons
        if (!isUser) {
            if (msg.sources && msg.sources.length > 0) {
                this.renderSources(messageEl, msg.sources);
            }
            this.updateAssistantActionButtons(messageEl, msg);
        } else {
            // For user messages, allow simple copy option
            this.updateUserActionButtons(messageEl, msg);
        }

        return messageEl;
    },

    /**
     * Render citation sources for assistant messages
     */
    renderSources(messageEl, sources) {
        const sourcesContainer = messageEl.querySelector('.message-sources-container');
        if (!sourcesContainer || !sources || sources.length === 0) return;

        let sourcesListMarkup = '';
        sources.forEach(src => {
            const domain = new URL(src.url).hostname.replace('www.', '');
            const typeClass = src.type === 'wikipedia' ? 'source-wiki' : 'source-web';
            sourcesListMarkup += `
                <a href="${src.url}" target="_blank" rel="noopener noreferrer" class="source-link ${typeClass}">
                    <span class="source-link-icon">${src.type === 'wikipedia' ? '📚' : '🌐'}</span>
                    <span class="source-link-title">${Utils.escapeHtml(src.title)}</span>
                    <span class="source-link-domain">${domain}</span>
                </a>
            `;
        });

        sourcesContainer.innerHTML = `
            <details class="collapsible-sources">
                <summary>Sources (${sources.length})</summary>
                <div class="sources-list">${sourcesListMarkup}</div>
            </details>
        `;
    },

    /**
     * Add Copy / Regenerate buttons to Assistant bubble
     */
    updateAssistantActionButtons(messageEl, msg) {
        const actionsContainer = messageEl.querySelector('.message-actions');
        if (!actionsContainer) return;

        actionsContainer.innerHTML = `
            <button class="msg-action-btn copy-btn" title="Copy response">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
            </button>
            <button class="msg-action-btn speak-btn" title="Listen response">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
                </svg>
            </button>
            <button class="msg-action-btn regenerate-btn" title="Regenerate response">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                </svg>
            </button>
        `;

        actionsContainer.querySelector('.copy-btn').addEventListener('click', () => {
            navigator.clipboard.writeText(msg.content).then(() => {
                Utils.showToast('Copied to clipboard', 'success');
            });
        });

        actionsContainer.querySelector('.speak-btn').addEventListener('click', () => {
            if (window.VoiceManager) {
                // temporarily unmute and speak this specific text
                const wasMuted = window.VoiceManager.isMuted;
                window.VoiceManager.isMuted = false;
                window.VoiceManager.speak(msg.content);
                window.VoiceManager.isMuted = wasMuted; // restore
            }
        });

        // Hide regenerate unless it is the last assistant message
        const regenBtn = actionsContainer.querySelector('.regenerate-btn');
        regenBtn.addEventListener('click', () => this.regenerateResponse(messageEl, msg));
    },

    /**
     * Add Copy button to User message bubble
     */
    updateUserActionButtons(messageEl, msg) {
        const actionsContainer = messageEl.querySelector('.message-actions');
        if (!actionsContainer) return;

        actionsContainer.innerHTML = `
            <button class="msg-action-btn copy-btn" title="Copy message">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
            </button>
        `;

        actionsContainer.querySelector('.copy-btn').addEventListener('click', () => {
            navigator.clipboard.writeText(msg.content).then(() => {
                Utils.showToast('Copied to clipboard', 'success');
            });
        });
    },

    /**
     * Preview image in overlay modal
     */
    previewImage(src) {
        // Create full screen visual preview overlay dynamically
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay img-preview-overlay';
        overlay.style.display = 'flex';
        overlay.style.zIndex = '2000';
        
        overlay.innerHTML = `
            <div class="img-preview-container">
                <img src="${src}" class="img-preview-large">
                <button class="modal-close" style="position:absolute; top:20px; right:20px; background:rgba(0,0,0,0.5); color:white;">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            </div>
        `;

        overlay.querySelector('.modal-close').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.remove();
        });

        document.body.appendChild(overlay);
    },

    /**
     * Scroll chat viewport to bottom
     */
    scrollToBottom(force = false) {
        const container = document.getElementById('chatContainer');
        if (!container) return;

        // Auto-scroll threshold: if user is within 150px of bottom, auto-scroll them
        const threshold = 150;
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight <= threshold;

        if (force || isNearBottom) {
            container.scrollTop = container.scrollHeight;
        }
    }
};

window.ChatEngine = ChatEngine;
