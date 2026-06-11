/**
 * Shared utility functions for a chatbot.
 */

const Utils = {
    /**
     * Format a date into relative time (e.g., "2 hours ago", "Yesterday", "Today")
     * @param {string|Date} dateVal 
     * @returns {string}
     */
    formatRelativeTime(dateVal) {
        if (!dateVal) return '';
        const date = new Date(dateVal);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHrs = Math.floor(diffMins / 60);
        const diffDays = Math.floor(diffHrs / 24);

        if (diffMins < 1) return 'Just now';
        if (diffMins < 60) return `${diffMins}m ago`;
        if (diffHrs < 24) {
            // Check if it's the same day
            if (date.getDate() === now.getDate()) {
                return `Today at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
            }
            return 'Yesterday';
        }
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        
        return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    },

    /**
     * Group items by date categories: Today, Yesterday, Previous 7 Days, Older
     * @param {Array} conversations 
     * @returns {Object}
     */
    groupConversationsByDate(conversations) {
        const groups = {
            today: [],
            yesterday: [],
            week: [],
            older: []
        };

        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
        const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

        conversations.forEach(c => {
            const date = new Date(c.updated_at || c.created_at).getTime();
            if (date >= startOfToday) {
                groups.today.push(c);
            } else if (date >= startOfYesterday) {
                groups.yesterday.push(c);
            } else if (date >= startOfWeek) {
                groups.week.push(c);
            } else {
                groups.older.push(c);
            }
        });

        return groups;
    },

    /**
     * Debounce a function call
     * @param {Function} func 
     * @param {number} wait 
     * @returns {Function}
     */
    debounce(func, wait = 300) {
        let timeout;
        return function(...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), wait);
        };
    },

    /**
     * Generate a UUID v4
     * @returns {string}
     */
    uuidv4() {
        return ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>
            (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
        );
    },

    /**
     * Format file size in bytes to human-readable string
     * @param {number} bytes 
     * @returns {string}
     */
    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    },

    /**
     * Show toast notification
     * @param {string} message 
     * @param {'info'|'success'|'warning'|'error'} type 
     * @param {number} duration 
     */
    showToast(message, type = 'info', duration = 3000) {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        let icon = 'ℹ️';
        if (type === 'success') icon = '✅';
        if (type === 'warning') icon = '⚠️';
        if (type === 'error') icon = '❌';

        toast.innerHTML = `
            <span class="toast-icon">${icon}</span>
            <span class="toast-message">${message}</span>
        `;

        container.appendChild(toast);

        // Fade in
        setTimeout(() => toast.classList.add('show'), 10);

        // Remove after duration
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, duration);
    },

    /**
     * Safe HTML escaping
     * @param {string} unsafe 
     * @returns {string}
     */
    escapeHtml(unsafe) {
        return unsafe
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }
};

// Expose to window
window.Utils = Utils;
