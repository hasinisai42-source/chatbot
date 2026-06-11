# 🤖 AI Chatbot

A powerful AI-powered chatbot built with **Flask** and **Groq API**, featuring web search, file processing, markdown rendering, and vision capabilities.

## ✨ Features

- 💬 **AI Chat** — Powered by Groq's ultra-fast LLMs (LLaMA 3.3 70B)
- 🔍 **Web Search** — Real-time DuckDuckGo search integration
- 📄 **File Processing** — Upload and analyze PDFs, Word documents, and images
- 👁️ **Vision Support** — Image understanding via LLaMA 4 Scout
- 📝 **Markdown Rendering** — Beautiful formatted responses
- 💾 **Chat History** — Persistent conversations with SQLite database
- ⚙️ **Settings** — Customizable model and behavior settings

## 🚀 Getting Started

### Prerequisites

- Python 3.10+
- A [Groq API key](https://console.groq.com/)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/YOUR_USERNAME/chatbot.git
   cd chatbot
   ```

2. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env
   ```
   Then edit `.env` and add your Groq API key:
   ```
   GROQ_API_KEY=your_groq_api_key_here
   ```

4. **Run the application**
   ```bash
   python app.py
   ```

5. **Open in browser**
   Visit `http://localhost:5000`

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Flask (Python) |
| AI Model | Groq API (LLaMA 3.3 70B) |
| Vision Model | LLaMA 4 Scout |
| Database | SQLite |
| Frontend | HTML, CSS, JavaScript |
| Search | DuckDuckGo Search |

## 📁 Project Structure

```
chatbot/
├── app.py              # Main Flask application
├── database.py         # SQLite database management
├── groq_client.py      # Groq API client
├── web_search.py       # Web search integration
├── wiki_helper.py      # Wikipedia helper
├── file_processor.py   # File upload & processing
├── cache_manager.py    # Response caching
├── requirements.txt    # Python dependencies
├── .env.example        # Environment variables template
└── static/
    ├── css/style.css   # Styling
    └── js/             # Frontend JavaScript
```

## ⚠️ Important

Never commit your `.env` file — it contains sensitive API keys. Use `.env.example` as a template.

## 📄 License

MIT License — feel free to use and modify!
