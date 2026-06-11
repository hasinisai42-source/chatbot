/**
 * Markdown rendering and syntax highlighting wrapper.
 * Integrates marked.js and highlight.js.
 */

const MarkdownRenderer = {
    init() {
        if (typeof marked === 'undefined') {
            console.error('marked.js is not loaded.');
            return;
        }

        // Configure marked options
        marked.setOptions({
            gfm: true,
            breaks: true,
            headerIds: false,
            mangle: false,
            highlight: function(code, lang) {
                if (typeof hljs !== 'undefined') {
                    const language = hljs.getLanguage(lang) ? lang : 'plaintext';
                    return hljs.highlight(code, { language }).value;
                }
                return code;
            }
        });

        // Custom renderer for code blocks to add copy button and language badge
        const renderer = new marked.Renderer();
        const originalCodeRenderer = renderer.code.bind(renderer);

        renderer.code = function(code, language, escaped) {
            const langClass = language ? `language-${language}` : 'language-plaintext';
            const displayLang = language ? language.toUpperCase() : 'TEXT';
            
            // Highlight code
            let highlighted = code;
            if (typeof hljs !== 'undefined') {
                try {
                    const lang = language && hljs.getLanguage(language) ? language : 'plaintext';
                    highlighted = hljs.highlight(code, { language: lang }).value;
                } catch (e) {
                    console.error('Highlight.js error:', e);
                }
            } else {
                highlighted = Utils.escapeHtml(code);
            }

            return `
                <div class="code-block-wrapper">
                    <div class="code-block-header">
                        <span class="code-block-lang">${displayLang}</span>
                        <button class="copy-code-btn" onclick="MarkdownRenderer.copyCode(this)">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                            </svg>
                            <span>Copy</span>
                        </button>
                    </div>
                    <pre><code class="${langClass}">${highlighted}</code></pre>
                </div>
            `;
        };

        marked.use({ renderer });
    },

    /**
     * Render markdown text to HTML
     * @param {string} text 
     * @returns {string} HTML
     */
    render(text) {
        if (!text) return '';
        try {
            // marked() is synchronous in marked v12
            return marked.parse(text);
        } catch (e) {
            console.error('Error parsing markdown:', e);
            return Utils.escapeHtml(text);
        }
    },

    /**
     * Copy code block contents to clipboard
     * @param {HTMLElement} btn 
     */
    copyCode(btn) {
        const wrapper = btn.closest('.code-block-wrapper');
        const codeElement = wrapper.querySelector('code');
        const code = codeElement.textContent;

        navigator.clipboard.writeText(code).then(() => {
            const span = btn.querySelector('span');
            const originalText = span.textContent;
            span.textContent = 'Copied!';
            btn.classList.add('copied');
            
            setTimeout(() => {
                span.textContent = originalText;
                btn.classList.remove('copied');
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy text: ', err);
            Utils.showToast('Failed to copy code', 'error');
        });
    }
};

// Initialize on load if marked is available
if (typeof marked !== 'undefined') {
    MarkdownRenderer.init();
}

window.MarkdownRenderer = MarkdownRenderer;
