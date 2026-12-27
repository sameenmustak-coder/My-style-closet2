import { useState, useRef, useEffect, type FormEvent } from 'react';
import { X, Send, Image as ImageIcon, Mic, Sparkles, Trash2, Globe } from 'lucide-react';
import { Button } from '../../../shared/ui/index.ts';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
  productSuggestion?: {
    id: number;
    name: string;
    price: string;
    image_url: string;
  };
}

export function AiChatbotWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: 'Namaste! Welcome to My Style Closet AI Assistant. How can I help you find dresses, tailors, or check order status today? (Supported: English, हिन्दी, ಕನ್ನಡ)',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [language, setLanguage] = useState<'en' | 'hi' | 'kn'>('en');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [isOpen, messages]);

  const handleSend = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!input.trim()) return;

    const userText = input.trim();
    const userMsg: ChatMessage = {
      id: String(Date.now()),
      sender: 'user',
      text: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    // Simulate smart backend/OpenAI + Pinecone retrieval
    setTimeout(() => {
      let botReply =
        'I can help you browse exquisite sarees, kurtis, and custom tailoring services.';
      let suggestion = undefined;

      const lower = userText.toLowerCase();
      if (lower.includes('wedding') || lower.includes('bridal') || lower.includes('saree')) {
        botReply =
          language === 'hi'
            ? 'शादियों के लिए हमारे पास रॉयल जरी सिल्क साड़ी और भारी कढ़ाई वाले लहंगे उपलब्ध हैं।'
            : language === 'kn'
              ? 'ಮದುವೆಗಳಿಗೆ ನಮ್ಮಲ್ಲಿ ರಾಯಲ್ ಜರಿ ಸಿಲ್ಕ್ ಸೀರೆಗಳು ಮತ್ತು ಲೆಹಂಗಾಗಳಿವೆ.'
              : 'For weddings, our Royal Zari Silk Saree and Bridal Lehengas are exceptionally popular.';
        suggestion = {
          id: 1,
          name: 'Royal Zari Silk Saree',
          price: '₹3,500',
          image_url:
            'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&q=80&w=400',
        };
      } else if (lower.includes('track') || lower.includes('order')) {
        botReply =
          'You can view your active orders and delivery status under "My Orders" in your Account dashboard.';
      } else if (
        lower.includes('tailor') ||
        lower.includes('custom') ||
        lower.includes('stitching')
      ) {
        botReply =
          'Head over to "Custom Studio" to submit your measurements and connect with expert local tailors in Gokak.';
      } else if (lower.includes('upload') || lower.includes('sell')) {
        botReply =
          'Sellers can easily upload new products with photos, prices, and sizes through the Seller Dashboard -> Upload Products.';
      }

      const botMsg: ChatMessage = {
        id: String(Date.now() + 1),
        sender: 'bot',
        text: botReply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        productSuggestion: suggestion,
      };

      setMessages((prev) => [...prev, botMsg]);
      setIsTyping(false);
    }, 800);
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: 'welcome',
        sender: 'bot',
        text: 'Chat history cleared. How else can I assist your fashion journey today?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <>
      {/* Floating button */}
      <div className="fixed bottom-6 right-6 z-50">
        {!isOpen && (
          <button
            onClick={() => setIsOpen(true)}
            aria-label="Open AI Fashion Assistant"
            className="group flex h-14 w-14 items-center justify-center rounded-full bg-wine text-white shadow-xl transition duration-300 ease-[var(--msc-ease-out)] hover:-translate-y-0.5 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-wine"
          >
            <Sparkles className="h-6 w-6 transition-transform duration-300 ease-[var(--msc-ease-out)] group-hover:rotate-12" />
          </button>
        )}
      </div>

      {/* Chat window */}
      {isOpen && (
        <div className="msc-chat-panel fixed bottom-4 right-3 z-50 flex h-[min(540px,calc(100vh-32px))] w-[min(420px,calc(100vw-24px))] flex-col overflow-hidden rounded-[20px] border border-line bg-surface shadow-2xl sm:bottom-6 sm:right-6">
          {/* Header */}
          <div className="flex items-center justify-between bg-deep px-4 py-3.5 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-wine text-white">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold tracking-wide">
                  My Style Assistant
                </h3>
                <p className="text-[11px] text-[#e0d2c8]">AI Fashion & Order Support</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setLanguage((l) => (l === 'en' ? 'hi' : l === 'hi' ? 'kn' : 'en'))}
                title="Switch Language (EN / HI / KN)"
                className="rounded p-1.5 text-xs font-semibold text-[#eadfe2] hover:bg-white/10"
              >
                <Globe className="h-4 w-4" />
                <span className="text-[10px] uppercase">{language}</span>
              </button>
              <button
                onClick={handleClearChat}
                title="Clear History"
                className="rounded p-1.5 text-[#eadfe2] hover:bg-white/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                aria-label="Close Chat"
                className="rounded p-1.5 text-[#eadfe2] hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Messages list */}
          <div className="flex-1 overflow-y-auto bg-canvas p-4 space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`msc-reveal flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-wine text-white rounded-br-sm'
                      : 'border border-line bg-surface text-ink rounded-bl-sm shadow-sm'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.productSuggestion && (
                    <div className="mt-2.5 flex items-center gap-3 rounded-lg border border-line bg-canvas p-2">
                      <img
                        src={msg.productSuggestion.image_url}
                        alt={msg.productSuggestion.name}
                        className="h-12 w-10 rounded object-cover"
                      />
                      <div className="flex-1">
                        <h4 className="font-display text-xs font-semibold text-deep">
                          {msg.productSuggestion.name}
                        </h4>
                        <p className="text-[11px] font-semibold text-wine">
                          {msg.productSuggestion.price}
                        </p>
                      </div>
                    </div>
                  )}
                  <span
                    className={`mt-1 block text-[10px] ${
                      msg.sender === 'user' ? 'text-white/70 text-right' : 'text-muted'
                    }`}
                  >
                    {msg.timestamp}
                  </span>
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="flex items-center gap-1.5 rounded-2xl border border-line bg-surface px-4 py-2.5 w-20 shadow-sm">
                <span className="h-2 w-2 animate-bounce rounded-full bg-wine"></span>
                <span className="h-2 w-2 animate-bounce rounded-full bg-wine [animation-delay:0.2s]"></span>
                <span className="h-2 w-2 animate-bounce rounded-full bg-wine [animation-delay:0.4s]"></span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick suggestions */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-line bg-surface px-3 py-2">
            {['Wedding sarees', 'Track my order', 'Custom tailoring', 'Budget kurtis'].map(
              (chip) => (
                <button
                  key={chip}
                  onClick={() => setInput(chip)}
                  className="shrink-0 rounded-full border border-line bg-canvas px-3 py-1 text-[11px] font-medium text-ink transition hover:border-wine hover:text-wine"
                >
                  {chip}
                </button>
              ),
            )}
          </div>

          {/* Input form */}
          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-line bg-surface p-3"
          >
            <button
              type="button"
              title="Upload Dress Inspiration Image"
              className="rounded-lg p-2 text-muted hover:bg-cream hover:text-wine"
            >
              <ImageIcon className="h-5 w-5" />
            </button>
            <button
              type="button"
              title="Voice Input"
              className="rounded-lg p-2 text-muted hover:bg-cream hover:text-wine"
            >
              <Mic className="h-5 w-5" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about dresses, tailors, or orders..."
              className="flex-1 rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-wine focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wine"
            />
            <Button type="submit" size="sm" aria-label="Send message">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </>
  );
}
