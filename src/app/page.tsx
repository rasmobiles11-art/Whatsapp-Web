"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import BroadcastModal from "@/components/BroadcastModal";
import ChatIcon from "@/components/ChatIcon";
import type { ConversationWithLastMessage, Message } from "@/lib/types";
import "./whatsapp.css";

type ChatFilter = "all" | "agent" | "human";

function formatTime(date: string) {
  return new Date(date).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatConversationTime(date: string) {
  const value = new Date(date);
  const today = new Date();
  if (value.toDateString() === today.toDateString()) return formatTime(date);
  return value.toLocaleDateString([], { day: "numeric", month: "short" });
}

function formatMessageDate(date: string) {
  const value = new Date(date);
  const today = new Date();
  if (value.toDateString() === today.toDateString()) return "Today";
  today.setDate(today.getDate() - 1);
  if (value.toDateString() === today.toDateString()) return "Yesterday";
  return value.toLocaleDateString([], {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function Avatar({ name, phone, large = false }: {
  name: string | null;
  phone: string;
  large?: boolean;
}) {
  const label = name?.trim() || phone;
  const initials = name?.trim()
    ? name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()
    : phone.slice(-2);

  return (
    <span className={`chat-avatar${large ? " chat-avatar-large" : ""}`} aria-label={label}>
      {initials}
    </span>
  );
}

export default function Dashboard() {
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);

  const [conversations, setConversations] = useState<ConversationWithLastMessage[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ChatFilter>("all");
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [changingMode, setChangingMode] = useState(false);
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  function formatPhone(phone: string) {
    return phone.startsWith("+") ? phone : `+${phone}`;
  }

  function parseMediaContent(content: string): {
    type: "image" | "audio" | "video" | "document";
    url: string;
    name: string;
    caption?: string;
  } | null {
    if (!content?.startsWith("__MEDIA__:")) return null;
    try {
      return JSON.parse(content.slice("__MEDIA__:".length));
    } catch {
      return null;
    }
  }

  function formatPreview(lastMessage: string | null, phone: string) {
    if (!lastMessage) return formatPhone(phone);
    const media = parseMediaContent(lastMessage);
    if (!media) return lastMessage;
    if (media.type === "image") return media.caption ? `📷 ${media.caption}` : "📷 Photo";
    if (media.type === "audio") return "🎤 Voice message";
    if (media.type === "video") return media.caption ? `🎥 ${media.caption}` : "🎥 Video";
    return `📄 ${media.name}`;
  }

  function openFilePicker(accept: string) {
    setAttachMenuOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.accept = accept;
      fileInputRef.current.click();
    }
  }

  async function sendMediaFile(file: File | Blob, filename: string) {
    if (!selectedId || sending) return;
    setSending(true);
    setActionError(null);
    try {
      const formData = new FormData();
      formData.append("file", file, filename);
      if (input.trim()) formData.append("caption", input.trim());

      const res = await fetch(`/api/conversations/${selectedId}/send-media`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send media");
      setInput("");
      await fetchMessages(selectedId);
      await fetchConversations();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to send media");
    } finally {
      setSending(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      sendMediaFile(file, file.name);
      e.target.value = "";
    }
  }

  async function toggleRecording() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = MediaRecorder.isTypeSupported("audio/ogg; codecs=opus")
          ? "audio/ogg; codecs=opus"
          : MediaRecorder.isTypeSupported("audio/webm; codecs=opus")
          ? "audio/webm; codecs=opus"
          : "audio/webm";
        const ext = mime.includes("ogg") ? "ogg" : "webm";
        const audioBlob = new Blob(audioChunksRef.current, { type: mime });
        if (audioBlob.size > 0) {
          sendMediaFile(audioBlob, `voice-${Date.now()}.${ext}`);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setActionError("Microphone access denied or unavailable.");
    }
  }

  const selected = conversations.find((chat) => chat.id === selectedId);
  const visibleConversations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return conversations.filter((chat) => {
      if (filter !== "all" && chat.mode !== filter) return false;
      if (!query) return true;
      return [chat.name, chat.phone, chat.last_message]
        .some((value) => value?.toLowerCase().includes(query));
    });
  }, [conversations, filter, search]);

  const fetchConversations = useCallback(async () => {
    try {
      const response = await fetch("/api/conversations");
      const data: unknown = await response.json();
      if (!response.ok || !Array.isArray(data)) throw new Error("Could not load chats");
      setConversations(data as ConversationWithLastMessage[]);
      setConversationsError(null);
    } catch {
      setConversationsError("Could not load chats. Check your connection and try again.");
    } finally {
      setConversationsLoading(false);
    }
  }, []);

  const fetchMessages = useCallback(async (conversationId: string) => {
    try {
      const response = await fetch(`/api/conversations/${conversationId}/messages`);
      const data: unknown = await response.json();
      if (selectedIdRef.current !== conversationId) return;
      if (!response.ok || !Array.isArray(data)) throw new Error("Could not load messages");
      setMessages(data as Message[]);
      setMessagesError(null);
    } catch {
      if (selectedIdRef.current !== conversationId) return;
      setMessagesError("Could not load messages. Please try again.");
    } finally {
      if (selectedIdRef.current === conversationId) {
        setMessagesLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!recording) {
      setRecordingSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [recording]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    if (!selectedId) return;
    setMessagesLoading(true);
    setMessages([]);
    setMessagesError(null);
    setActionError(null);
    fetchMessages(selectedId);
  }, [selectedId, fetchMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel("realtime-messages")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          const message = payload.new as Message;
          if (message.conversation_id === selectedId) {
            setMessages((previous) => previous.some((item) => item.id === message.id)
              ? previous : [...previous, message]);
          }
          fetchConversations();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => fetchConversations()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedId, fetchConversations, supabase]);

  async function toggleMode() {
    if (!selected || changingMode) return;
    const nextMode = selected.mode === "agent" ? "human" : "agent";
    setChangingMode(true);
    setActionError(null);
    try {
      const response = await fetch(`/api/conversations/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: nextMode }),
      });
      if (!response.ok) throw new Error("Could not change reply mode");
      setConversations((previous) => previous.map((chat) =>
        chat.id === selected.id ? { ...chat, mode: nextMode } : chat
      ));
    } catch {
      setActionError("Reply mode could not be changed. Please try again.");
    } finally {
      setChangingMode(false);
    }
  }

  async function handleSend() {
    const message = input.trim();
    const targetId = selectedId;
    if (!message || !targetId || sending) return;

    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: Message = {
      id: tempId,
      conversation_id: targetId,
      role: "assistant",
      content: message,
      whatsapp_msg_id: null,
      created_at: new Date().toISOString(),
    };

    setInput("");
    setActionError(null);
    setMessages((prev) => [...prev, optimisticMsg]);
    setSending(true);

    try {
      const response = await fetch(`/api/conversations/${targetId}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const saved = await response.json();
      if (!response.ok) throw new Error(saved?.error || "Could not send message");

      if (selectedIdRef.current === targetId) {
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m.id !== tempId);
          if (withoutTemp.some((m) => m.id === saved.id)) return withoutTemp;
          return [...withoutTemp, saved as Message];
        });
      }
      fetchConversations();
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInput(message);
      setActionError("Message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className={`whatsapp-shell${selected ? " mobile-chat-open" : ""}`}>
      <nav className="utility-rail" aria-label="Main navigation">
        <div className="rail-top">
          <div className="rail-brand" aria-hidden="true"><ChatIcon name="chat" size={21} /></div>
          <button className="rail-button active" type="button" aria-label="Chats" aria-current="page"
            onClick={() => setSelectedId(null)} title="Chats">
            <ChatIcon name="chat" size={23} />
          </button>
          <button className="rail-button" type="button" aria-label="Broadcast"
            onClick={() => setIsBroadcastOpen(true)} title="Broadcast">
            <ChatIcon name="broadcast" size={23} />
          </button>
        </div>
        <div className="rail-bottom">
          <span className="rail-profile" title="WhatsApp AI Agent">WA</span>
        </div>
      </nav>

      <aside className="conversation-panel" aria-label="Conversations">
        <div className="conversation-header">
          <div className="conversation-heading">
            <div>
              <h1>Chats</h1>
              <p>WhatsApp AI Agent <span className="heading-dot">·</span> {conversations.length} conversation{conversations.length === 1 ? "" : "s"}</p>
            </div>
            <button className="icon-button new-broadcast" type="button" onClick={() => setIsBroadcastOpen(true)}
              aria-label="New broadcast" title="New broadcast">
              <ChatIcon name="broadcast" size={21} />
            </button>
          </div>
          <label className="chat-search">
            <ChatIcon name="search" size={19} />
            <input value={search} onChange={(event) => setSearch(event.target.value)}
              type="search" placeholder="Search chats" aria-label="Search chats" />
          </label>
          <div className="chat-filters" aria-label="Filter chats">
            {([
              ["all", "All"],
              ["agent", "AI"],
              ["human", "Human"],
            ] as const).map(([value, label]) => (
              <button key={value} type="button"
                className={`filter-chip${filter === value ? " selected" : ""}`}
                aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="conversation-list">
          {conversationsError && (
            <div className="list-error" role="alert">
              <span>{conversationsError}</span>
              <button type="button" onClick={fetchConversations} aria-label="Retry loading chats">
                <ChatIcon name="refresh" size={17} />
              </button>
            </div>
          )}
          {conversationsLoading ? (
            <div className="list-state" role="status"><span className="loading-ring" />Loading chats…</div>
          ) : visibleConversations.length === 0 && !conversationsError ? (
            <div className="list-empty">
              <span className="list-empty-icon"><ChatIcon name={search || filter !== "all" ? "search" : "chat"} size={27} /></span>
              <strong>{search || filter !== "all" ? "No matching chats" : "No conversations yet"}</strong>
              <p>{search || filter !== "all" ? "Try a different search or filter." : "Your conversations will appear here when someone messages you."}</p>
            </div>
          ) : (
            visibleConversations.map((chat) => (
              <button key={chat.id} type="button"
                className={`conversation-row${selectedId === chat.id ? " selected" : ""}`}
                onClick={() => setSelectedId(chat.id)}
                aria-current={selectedId === chat.id ? "true" : undefined}>
                <Avatar name={chat.name} phone={chat.phone} />
                <span className="conversation-row-main">
                  <span className="conversation-row-top">
                    <span className="conversation-name">{chat.name || chat.phone}</span>
                    <time>{formatConversationTime(chat.updated_at)}</time>
                  </span>
                  <span className="conversation-row-bottom">
                    <span className="conversation-preview">{formatPreview(chat.last_message, chat.phone)}</span>
                    <span className={`mode-indicator ${chat.mode}`} title={chat.mode === "agent" ? "AI replies" : "Human replies"}>
                      {chat.mode === "agent" ? "AI" : "You"}
                    </span>
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
        <div className="conversation-footer"><ChatIcon name="lock" size={12} /> Manage chats and broadcasts in one place</div>
      </aside>

      <section className="chat-panel" aria-label={selected ? `Chat with ${selected.name || selected.phone}` : "Chat"}>
        {!selected ? (
          <div className="welcome-panel">
            <div className="welcome-content">
              <div className="welcome-illustration" aria-hidden="true">
                <div className="welcome-phone">
                  <span className="phone-top" />
                  <span className="phone-message one" />
                  <span className="phone-message two" />
                  <span className="phone-message three" />
                  <span className="phone-bottom" />
                </div>
                <span className="welcome-bubble"><ChatIcon name="chat" size={31} /></span>
              </div>
              <h2>WhatsApp AI Agent</h2>
              <p>Select a conversation to view messages and reply from here.</p>
              <span className="welcome-rule" />
              <small>Stay close to every conversation.</small>
            </div>
            <div className="welcome-footer">Your messages appear here when you select a chat</div>
          </div>
        ) : (
          <>
            <header className="chat-header">
              <div className="chat-contact">
                <button type="button" className="icon-button chat-back" onClick={() => setSelectedId(null)}
                  aria-label="Back to chats"><ChatIcon name="back" size={22} /></button>
                <Avatar name={selected.name} phone={selected.phone} large />
                <div className="chat-contact-info">
                  <h2>{selected.name || formatPhone(selected.phone)}</h2>
                  <p>{formatPhone(selected.phone)}</p>
                </div>
              </div>
              <button type="button" className={`mode-toggle ${selected.mode}`} onClick={toggleMode}
                disabled={changingMode} title="Switch who replies to this chat">
                <ChatIcon name={selected.mode === "agent" ? "robot" : "person"} size={17} />
                <span>{selected.mode === "agent" ? "AI replies" : "Human replies"}</span>
              </button>
            </header>

            <div className="message-canvas">
              <div className="message-stream">
                {messagesLoading ? (
                  <div className="canvas-status" role="status"><span className="loading-ring" />Loading messages…</div>
                ) : messagesError ? (
                  <div className="canvas-status error" role="alert">
                    {messagesError}
                    <button type="button" onClick={() => fetchMessages(selected.id)}>Try again</button>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="canvas-status">No messages in this conversation yet.</div>
                ) : (
                  messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const showDate = !previous ||
                      new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
                    return (
                      <div key={message.id}>
                        {showDate && <div className="message-date"><span>{formatMessageDate(message.created_at)}</span></div>}
                        <div className={`message-line ${message.role === "user" ? "incoming" : "outgoing"}`}>
                          <div className="message-bubble">
                            {(() => {
                              const media = parseMediaContent(message.content);
                              if (!media) {
                                return <span className="message-text">{message.content}</span>;
                              }
                              return (
                                <div className="flex flex-col gap-1.5">
                                  {media.type === "image" && (
                                    <a href={media.url} target="_blank" rel="noopener noreferrer">
                                      <img
                                        src={media.url}
                                        alt={media.name}
                                        className="max-w-[280px] max-h-[320px] rounded-lg object-cover cursor-pointer"
                                      />
                                    </a>
                                  )}
                                  {media.type === "video" && (
                                    <video
                                      src={media.url}
                                      controls
                                      className="max-w-[280px] max-h-[320px] rounded-lg"
                                    />
                                  )}
                                  {media.type === "audio" && (
                                    <audio src={media.url} controls className="w-60 h-9" />
                                  )}
                                  {media.type === "document" && (
                                    <a
                                      href={media.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-black/20 hover:bg-black/30 transition-colors"
                                    >
                                      <span className="text-lg">📄</span>
                                      <span className="text-xs underline truncate max-w-[200px]">
                                        {media.name}
                                      </span>
                                    </a>
                                  )}
                                  {media.caption && (
                                    <span className="message-text">{media.caption}</span>
                                  )}
                                </div>
                              );
                            })()}
                            <time className="message-time inline-flex items-center gap-1 ml-2 relative top-1 leading-none">
                              <span>{formatTime(message.created_at)}</span>
                              {message.role === "assistant" && (
                                <span
                                  className={
                                    message.id.startsWith("temp-")
                                      ? "text-white/60 inline-flex items-center"
                                      : "text-[#53bdeb] inline-flex items-center"
                                  }
                                  title={message.id.startsWith("temp-") ? "Sending" : "Delivered"}
                                >
                                  {message.id.startsWith("temp-") ? (
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                      <path d="M9.75 17.5a.997.997 0 0 1-.707-.293l-3.75-3.75a1 1 0 1 1 1.414-1.414L9.75 15.086l7.543-7.543a1 1 0 1 1 1.414 1.414l-8.25 8.25a.997.997 0 0 1-.707.293Z" />
                                    </svg>
                                  ) : (
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                      <path d="M14.73 6.01a1 1 0 0 1 1.41-.15l.01.01a1 1 0 0 1 .15 1.41L7.6 18.01a1 1 0 0 1-.73.37h-.05c-.26 0-.52-.11-.71-.3l-4.03-4.09a.99.99 0 0 1 0-1.41.99.99 0 0 1 1.41 0l3.25 3.29 7.99-9.86Zm5.71.12a1 1 0 0 1 1.41-.15h-.01a1 1 0 0 1 .15 1.41l-8.41 10.45a1 1 0 0 1-.73.37h-.05a1 1 0 0 1-.71-.3l-1.36-1.26a.55.55 0 0 1-.02-.81l.56-.68c.21-.2.53-.21.75-.03l.71.58 7.71-9.58Z" />
                                    </svg>
                                  )}
                                </span>
                              )}
                            </time>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="composer-wrap relative">
              {actionError && (
                <div className="composer-error flex items-center justify-between gap-2" role="alert">
                  <span>{actionError}</span>
                  <button type="button" onClick={() => setActionError(null)} className="text-xs opacity-70 hover:opacity-100">✕</button>
                </div>
              )}
              {recording && (
                <div className="text-xs text-red-400 px-3 pb-2 flex items-center gap-2 font-medium">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                  <span>
                    Recording voice message ({Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, "0")}) — Click ■ to send
                  </span>
                </div>
              )}
              {attachMenuOpen && (
                <div className="absolute bottom-20 left-4 z-30 w-52 rounded-2xl bg-[#233138] border border-white/10 shadow-2xl py-2 flex flex-col">
                  <button
                    type="button"
                    onClick={() => openFilePicker(".pdf,.doc,.docx,.xls,.xlsx,.txt")}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-white/90 hover:bg-white/10 text-left transition-colors"
                  >
                    <span className="w-7 h-7 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-sm">📄</span>
                    <span>Document</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openFilePicker("image/*,video/*")}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-white/90 hover:bg-white/10 text-left transition-colors"
                  >
                    <span className="w-7 h-7 rounded-full bg-sky-500/20 text-sky-400 flex items-center justify-center text-sm">🖼️</span>
                    <span>Photos &amp; videos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openFilePicker("audio/*")}
                    className="flex items-center gap-3 px-4 py-2.5 text-sm text-white/90 hover:bg-white/10 text-left transition-colors"
                  >
                    <span className="w-7 h-7 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-sm">🎧</span>
                    <span>Audio</span>
                  </button>
                </div>
              )}
              <form className="message-composer" onSubmit={(event) => { event.preventDefault(); setAttachMenuOpen(false); handleSend(); }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                  onChange={handleFileSelect}
                  style={{ display: "none" }}
                />
                <button
                  type="button"
                  onClick={() => setAttachMenuOpen((prev) => !prev)}
                  disabled={sending || recording}
                  title="Attach"
                  aria-label="Attach file"
                  className="text-white/60 hover:text-white transition-colors px-1.5"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                  </svg>
                </button>
                <input type="text" value={input} onChange={(event) => setInput(event.target.value)}
                  disabled={sending || recording} aria-label="Message" placeholder={recording ? "Recording voice message..." : "Type a message"} />
                {input.trim() ? (
                  <button type="submit" disabled={sending} aria-label={sending ? "Sending message" : "Send message"}>
                    <ChatIcon name="send" size={21} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={toggleRecording}
                    disabled={sending}
                    title={recording ? "Stop & send voice message" : "Record voice message"}
                    aria-label={recording ? "Stop recording" : "Record voice message"}
                    className={recording ? "text-red-500 animate-pulse" : "text-white/70 hover:text-white"}
                  >
                    {recording ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="6" width="12" height="12" rx="2" />
                      </svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" y1="19" x2="12" y2="23" />
                        <line x1="8" y1="23" x2="16" y2="23" />
                      </svg>
                    )}
                  </button>
                )}
              </form>
            </div>
          </>
        )}
      </section>

      <BroadcastModal
        isOpen={isBroadcastOpen}
        onClose={() => setIsBroadcastOpen(false)}
        onBroadcastComplete={() => {
          fetchConversations();
          if (selectedId) {
            fetchMessages(selectedId);
          }
        }}
      />
    </main>
  );
}
