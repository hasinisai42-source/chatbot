/**
 * Handles exporting chat history as TXT or PDF files.
 */

const ChatExporter = {
    /**
     * Export conversation as a plain text file.
     * @param {string} title - Conversation title
     * @param {Array} messages - List of messages
     */
    exportAsTxt(title, messages) {
        if (!messages || messages.length === 0) {
            Utils.showToast('No messages to export', 'warning');
            return;
        }

        let content = `=========================================\n`;
        content += ` a chatbot Conversation: ${title}\n`;
        content += ` Exported on: ${new Date().toLocaleString()}\n`;
        content += `=========================================\n\n`;

        messages.forEach(msg => {
            const role = msg.role === 'user' ? 'User' : 'a chatbot';
            const date = msg.created_at ? new Date(msg.created_at).toLocaleString() : '';
            content += `[${role}] - ${date}\n`;
            content += `${msg.content}\n`;
            
            // Append sources if present
            if (msg.sources && msg.sources.length > 0) {
                content += `Sources:\n`;
                msg.sources.forEach(src => {
                    content += ` - [${src.title}] (${src.url})\n`;
                });
            }
            content += `\n-----------------------------------------\n\n`;
        });

        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${this.sanitizeFilename(title)}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        Utils.showToast('Conversation exported as TXT', 'success');
    },

    /**
     * Export conversation as a styled PDF using jsPDF.
     * @param {string} title - Conversation title
     * @param {Array} messages - List of messages
     */
    exportAsPdf(title, messages) {
        if (!messages || messages.length === 0) {
            Utils.showToast('No messages to export', 'warning');
            return;
        }

        if (typeof window.jspdf === 'undefined') {
            Utils.showToast('PDF Export library not loaded', 'error');
            return;
        }

        try {
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            
            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();
            const margin = 15;
            let y = 20;

            // Draw header
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(20);
            doc.setTextColor(124, 58, 237); // Accent color (violet #7c3aed)
            doc.text('a chatbot Export', margin, y);
            
            y += 8;
            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(10);
            doc.setTextColor(113, 113, 122); // Secondary text (#71717a)
            doc.text(`Conversation: ${title}`, margin, y);
            doc.text(`Date: ${new Date().toLocaleString()}`, pageWidth - margin - 50, y);

            y += 6;
            doc.setDrawColor(228, 228, 231); // Border color (#e4e4e7)
            doc.setLineWidth(0.5);
            doc.line(margin, y, pageWidth - margin, y);
            
            y += 12;

            messages.forEach((msg, idx) => {
                const role = msg.role === 'user' ? 'User' : 'a chatbot';
                
                // Page break check
                if (y > pageHeight - 30) {
                    doc.addPage();
                    y = 20;
                }

                // Sender role header
                doc.setFont('Helvetica', 'bold');
                doc.setFontSize(11);
                if (msg.role === 'user') {
                    doc.setTextColor(30, 41, 59); // Slate-800
                } else {
                    doc.setTextColor(124, 58, 237); // Violet-600
                }
                doc.text(role, margin, y);
                
                // Date
                const dateText = msg.created_at ? new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : '';
                doc.setFont('Helvetica', 'italic');
                doc.setFontSize(9);
                doc.setTextColor(156, 163, 175);
                doc.text(dateText, margin + 20, y);

                y += 6;

                // Message content
                doc.setFont('Helvetica', 'normal');
                doc.setFontSize(10);
                doc.setTextColor(55, 65, 81); // Slate-700

                // Clean content from Markdown symbols for plain text jsPDF display
                const cleanContent = this.stripMarkdownForPdf(msg.content);
                const splitText = doc.splitTextToSize(cleanContent, pageWidth - (margin * 2));
                
                splitText.forEach(line => {
                    if (y > pageHeight - 20) {
                        doc.addPage();
                        y = 20;
                    }
                    doc.text(line, margin, y);
                    y += 5;
                });

                // Sources if any
                if (msg.sources && msg.sources.length > 0) {
                    y += 2;
                    doc.setFont('Helvetica', 'bold');
                    doc.setFontSize(9);
                    doc.setTextColor(113, 113, 122);
                    doc.text('Sources:', margin, y);
                    y += 4;

                    doc.setFont('Helvetica', 'normal');
                    doc.setFontSize(9);
                    msg.sources.forEach(src => {
                        if (y > pageHeight - 20) {
                            doc.addPage();
                            y = 20;
                        }
                        const srcText = `* ${src.title} (${src.url})`;
                        const splitSrc = doc.splitTextToSize(srcText, pageWidth - (margin * 2));
                        splitSrc.forEach(sLine => {
                            doc.text(sLine, margin + 4, y);
                            y += 4.5;
                        });
                    });
                }

                y += 8; // Spacing between messages
            });

            doc.save(`${this.sanitizeFilename(title)}.pdf`);
            Utils.showToast('Conversation exported as PDF', 'success');
        } catch (err) {
            console.error('Failed to export PDF: ', err);
            Utils.showToast('Failed to export PDF', 'error');
        }
    },

    /**
     * Helper to sanitize filename
     * @param {string} title 
     */
    sanitizeFilename(title) {
        return title.replace(/[^a-z0-9]/gi, '_').toLowerCase().slice(0, 30) || 'chat';
    },

    /**
     * Clean markdown syntax to make it look clean in a standard text-based PDF
     * @param {string} markdown 
     */
    stripMarkdownForPdf(markdown) {
        if (!markdown) return '';
        return markdown
            // Remove code block backticks
            .replace(/```[a-z]*\n?/gi, '')
            // Remove inline code backticks
            .replace(/`([^`]+)`/g, '$1')
            // Remove bold/italic symbols
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/\*([^*]+)\*/g, '$1')
            .replace(/__([^_]+)__/g, '$1')
            .replace(/_([^_]+)_/g, '$1')
            // Remove list markers
            .replace(/^\s*[-*+]\s+/gm, '')
            // Remove markdown links but keep text
            .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
            // Remove headers
            .replace(/^\s*#{1,6}\s+(.+)$/gm, '$1')
            // Normalize spacing
            .trim();
    }
};

window.ChatExporter = ChatExporter;
