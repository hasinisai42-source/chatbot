/**
 * Sidebar controller — handles conversation list loading, search, renaming, pinning, and deletion.
 */

const Sidebar = {
    conversations: [],
    activeConversationId: null,
    searchQuery: '',

    init() {
        this.bindEvents();
        this.loadConversations();
    },

    bindEvents() {
        const newChatBtn = document.getElementById('newChatBtn');
        const searchInput = document.getElementById('searchConversations');
        const hamburgerBtn = document.getElementById('hamburgerBtn');
        const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
        const sidebar = document.getElementById('sidebar');

        if (newChatBtn) {
            newChatBtn.addEventListener('click', () => this.createNewChat());
        }

        if (searchInput) {
            searchInput.addEventListener('input', Utils.debounce((e) => {
                this.searchQuery = e.target.value.toLowerCase().trim();
                this.renderConversations();
            }, 150));
        }

        // Responsive Hamburger Sidebar Toggle
        if (hamburgerBtn && sidebar) {
            hamburgerBtn.addEventListener('click', () => {
                sidebar.classList.add('mobile-open');
            });
        }

        if (sidebarCloseBtn && sidebar) {
            sidebarCloseBtn.addEventListener('click', () => {
                sidebar.classList.remove('mobile-open');
            });
        }

        // Close sidebar on window resize if open
        window.addEventListener('resize', () => {
            if (window.innerWidth > 768 && sidebar) {
                sidebar.classList.remove('mobile-open');
            }
        });
    },

    /**
     * Create a new chat conversation.
     */
    async createNewChat() {
        try {
            const res = await fetch('/api/conversations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: 'New Chat' })
            });
            if (!res.ok) throw new Error('Failed to create new conversation');
            
            const newConv = await res.json();
            
            // Reload list
            await this.loadConversations();
            
            // Set active and load in chat engine
            this.selectConversation(newConv.id);

            // Close mobile sidebar if open
            const sidebar = document.getElementById('sidebar');
            if (sidebar) sidebar.classList.remove('mobile-open');
        } catch (e) {
            console.error(e);
            Utils.showToast('Failed to create chat', 'error');
        }
    },

    /**
     * Fetch conversations from the backend
     */
    async loadConversations() {
        try {
            const res = await fetch('/api/conversations');
            if (!res.ok) throw new Error();
            this.conversations = await res.json();
            this.renderConversations();
        } catch (e) {
            console.error('Error fetching conversations:', e);
            Utils.showToast('Error loading conversations list', 'error');
        }
    },

    /**
     * Select a conversation
     * @param {string} id 
     */
    selectConversation(id) {
        this.activeConversationId = id;
        
        // Highlight active item in DOM
        const items = document.querySelectorAll('.conv-item');
        items.forEach(item => {
            if (item.dataset.id === id) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        // Trigger chat engine loading
        if (window.ChatEngine) {
            window.ChatEngine.loadConversation(id);
        }
    },

    /**
     * Group, filter, and render conversations in the sidebar
     */
    renderConversations() {
        const listContainer = document.getElementById('conversationList');
        if (!listContainer) return;

        listContainer.innerHTML = '';

        // Filter by search query
        let filtered = this.conversations;
        if (this.searchQuery) {
            filtered = this.conversations.filter(c => c.title.toLowerCase().includes(this.searchQuery));
        }

        if (filtered.length === 0) {
            listContainer.innerHTML = `<div class="sidebar-empty">No chats found</div>`;
            return;
        }

        // Separate pinned and unpinned
        const pinnedList = filtered.filter(c => c.is_pinned === 1 || c.is_pinned === true);
        const unpinnedList = filtered.filter(c => c.is_pinned !== 1 && c.is_pinned !== true);

        // Render Pinned section first if there are any
        if (pinnedList.length > 0) {
            const pinHeading = document.createElement('div');
            pinHeading.className = 'conv-group-heading';
            pinHeading.innerHTML = `
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                <span>Pinned</span>
            `;
            listContainer.appendChild(pinHeading);
            
            pinnedList.forEach(c => {
                const item = this.createConversationItemDOM(c);
                listContainer.appendChild(item);
            });
        }

        // Group unpinned conversations by relative date
        const groups = Utils.groupConversationsByDate(unpinnedList);
        const groupTitles = {
            today: 'Today',
            yesterday: 'Yesterday',
            week: 'Previous 7 days',
            older: 'Older'
        };

        Object.keys(groups).forEach(key => {
            const list = groups[key];
            if (list.length > 0) {
                const heading = document.createElement('div');
                heading.className = 'conv-group-heading';
                heading.textContent = groupTitles[key];
                listContainer.appendChild(heading);

                list.forEach(c => {
                    const item = this.createConversationItemDOM(c);
                    listContainer.appendChild(item);
                });
            }
        });
    },

    /**
     * Create conversation list item element
     * @param {Object} c - Conversation object
     * @returns {HTMLElement}
     */
    createConversationItemDOM(c) {
        const item = document.createElement('div');
        item.className = 'conv-item';
        item.dataset.id = c.id;
        
        if (c.id === this.activeConversationId) {
            item.classList.add('active');
        }

        const isPinned = c.is_pinned === 1 || c.is_pinned === true;

        item.innerHTML = `
            <div class="conv-icon">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                </svg>
            </div>
            <span class="conv-title">${Utils.escapeHtml(c.title)}</span>
            <div class="conv-actions">
                <button class="conv-action-btn pin-btn" title="${isPinned ? 'Unpin chat' : 'Pin chat'}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                </button>
                <button class="conv-action-btn rename-btn" title="Rename chat">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4z"/>
                    </svg>
                </button>
                <button class="conv-action-btn delete-btn" title="Delete chat">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                    </svg>
                </button>
            </div>
        `;

        // Click to select
        item.addEventListener('click', (e) => {
            // Avoid selecting if click was on action button
            if (e.target.closest('.conv-action-btn')) return;
            this.selectConversation(c.id);
        });

        // Pin button listener
        const pinBtn = item.querySelector('.pin-btn');
        pinBtn.addEventListener('click', () => this.togglePin(c.id, isPinned));

        // Rename button listener
        const renameBtn = item.querySelector('.rename-btn');
        renameBtn.addEventListener('click', () => this.startRename(c.id, c.title, item));

        // Delete button listener
        const deleteBtn = item.querySelector('.delete-btn');
        deleteBtn.addEventListener('click', () => this.deleteChat(c.id));

        return item;
    },

    /**
     * Toggle pinning/unpinning of conversation
     */
    async togglePin(id, isPinned) {
        try {
            const res = await fetch(`/api/conversations/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_pinned: !isPinned })
            });

            if (!res.ok) throw new Error();

            this.loadConversations(); // Reload lists
        } catch (e) {
            console.error(e);
            Utils.showToast('Failed to pin/unpin chat', 'error');
        }
    },

    /**
     * Start inline renaming of conversation title
     */
    startRename(id, title, itemDOM) {
        const titleSpan = itemDOM.querySelector('.conv-title');
        const actionsDiv = itemDOM.querySelector('.conv-actions');
        
        // Hide span and actions
        titleSpan.style.display = 'none';
        actionsDiv.style.display = 'none';

        // Add input field
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'conv-rename-input';
        input.value = title;
        
        itemDOM.insertBefore(input, actionsDiv);
        input.focus();
        input.select();

        const finishRename = async () => {
            const newTitle = input.value.trim();
            if (newTitle && newTitle !== title) {
                try {
                    const res = await fetch(`/api/conversations/${id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ title: newTitle })
                    });
                    if (!res.ok) throw new Error();
                    
                    titleSpan.textContent = newTitle;
                    
                    // If active, update top bar title too
                    if (id === this.activeConversationId) {
                        const topTitle = document.getElementById('topBarTitle');
                        if (topTitle) topTitle.textContent = newTitle;
                    }

                    // Reload list data
                    this.loadConversations();
                } catch (e) {
                    console.error(e);
                    Utils.showToast('Failed to rename chat', 'error');
                }
            }
            
            // Clean up inputs and show title again
            input.remove();
            titleSpan.style.display = '';
            actionsDiv.style.display = '';
        };

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') finishRename();
            if (e.key === 'Escape') {
                input.remove();
                titleSpan.style.display = '';
                actionsDiv.style.display = '';
            }
        });

        input.addEventListener('blur', finishRename);
    },

    /**
     * Delete chat conversation
     */
    async deleteChat(id) {
        const confirmDelete = confirm('Delete this conversation history?');
        if (!confirmDelete) return;

        try {
            const res = await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error();

            Utils.showToast('Conversation deleted', 'info');

            // If active chat was deleted, reset chat engine screen
            if (id === this.activeConversationId) {
                this.activeConversationId = null;
                if (window.ChatEngine) {
                    window.ChatEngine.resetToWelcomeScreen();
                }
            }

            this.loadConversations();
        } catch (e) {
            console.error(e);
            Utils.showToast('Failed to delete chat', 'error');
        }
    }
};

window.Sidebar = Sidebar;
