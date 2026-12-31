"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import BroadcastModal from "@/components/BroadcastModal";
import ChatIcon from "@/components/ChatIcon";
import EmojiPickerPopover from "@/components/EmojiPickerPopover";
import type { ConversationWithLastMessage, Message } from "@/lib/types";
import "./whatsapp.css";

type ChatFilter = "all" | "unread" | "favorites" | "agent" | "human";

const AVATAR_COLORS = [
  "#00a884",
  "#1f7aec",
  "#7c3aed",
  "#d97706",
  "#db2777",
  "#0891b2",
  "#059669",
  "#e11d48",
];

function getAvatarColor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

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
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (value.toDateString() === yesterday.toDateString()) return "Yesterday";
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

function isRecentlyActive(updatedAt: string) {
  return Date.now() - new Date(updatedAt).getTime() < 5 * 60 * 1000;
}

function Avatar({
  name,
  phone,
  small = false,
  online = false,
}: {
  name: string | null;
  phone: string;
  small?: boolean;
  online?: boolean;
}) {
  const label = name?.trim() || phone;
  const initials = name?.trim()
    ? name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase()
    : phone.slice(-2);
  const bg = getAvatarColor(label);

  return (
    <span className="wa-avatar-wrap">
      <span
        className={`wa-avatar${small ? " sm" : ""}`}
        style={{ backgroundColor: bg }}
        aria-label={label}
      >
        {initials}
      </span>
      {online && <span className="wa-online-dot" title="Recently active" />}
    </span>
  );
}

function renderHighlightedText(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="wa-search-highlight">
        {part}
      </mark>
    ) : (
      part
    )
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
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [favorites, setFavorites] = useState<string[]>([]);

  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [sidebarMenuOpen, setSidebarMenuOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [convoSearchOpen, setConvoSearchOpen] = useState(false);
  const [convoSearchQuery, setConvoSearchQuery] = useState("");
  const [contactInfoOpen, setContactInfoOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [changingMode, setChangingMode] = useState(false);
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  const prevConvoUpdatedRef = useRef<Record<string, string> | null>(null);
  const lastNotifiedMsgIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Load persisted favorites and theme
  useEffect(() => {
    try {
      const saved = localStorage.getItem("wa_favorites");
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setFavorites(parsed.filter((item): item is string => typeof item === "string"));
        }
      }
      const savedTheme = localStorage.getItem("wa_theme");
      if (savedTheme === "light" || savedTheme === "dark") {
        setTheme(savedTheme);
      }
      const savedNotif = localStorage.getItem("wa_notifications");
      if (savedNotif === "false") {
        setNotificationsEnabled(false);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const playNotificationSound = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {
      // Ignore audio autoplay restrictions
    }
  }, []);

  const triggerNotification = useCallback(
    (title: string, body: string, conversationId: string, msgId?: string) => {
      if (!notificationsEnabled) return;
      if (msgId && lastNotifiedMsgIdRef.current === msgId) return;
      if (msgId) lastNotifiedMsgIdRef.current = msgId;

      playNotificationSound();

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted" &&
        (document.hidden || selectedIdRef.current !== conversationId)
      ) {
        try {
          const notif = new Notification(title, {
            body: body.slice(0, 120),
            tag: conversationId,
          });
          notif.onclick = () => {
            window.focus();
            setSelectedId(conversationId);
            notif.close();
          };
        } catch {
          // Ignore notification errors
        }
      }
    },
    [notificationsEnabled, playNotificationSound]
  );

  async function toggleNotifications() {
    if (!notificationsEnabled) {
      setNotificationsEnabled(true);
      try {
        localStorage.setItem("wa_notifications", "true");
        if ("Notification" in window && Notification.permission === "default") {
          await Notification.requestPermission();
        }
      } catch {
        // Ignore
      }
      showToastMessage("Desktop & sound notifications enabled");
    } else {
      setNotificationsEnabled(false);
      try {
        localStorage.setItem("wa_notifications", "false");
      } catch {
        // Ignore
      }
      showToastMessage("Notifications muted");
    }
  }

  // Close popovers and menus on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setEmojiPickerOpen(false);
        setAttachMenuOpen(false);
        setSidebarMenuOpen(false);
        setChatMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("wa_theme", next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function showToastMessage(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }

  function toggleFavorite(id: string) {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        localStorage.setItem("wa_favorites", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setChatMenuOpen(false);
  }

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
  const totalUnread = useMemo(
    () => Object.values(unreadCounts).reduce((sum, count) => sum + count, 0),
    [unreadCounts]
  );

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.title =
        totalUnread > 0 ? `(${totalUnread}) WhatsApp AI Agent` : "WhatsApp AI Agent";
    }
  }, [totalUnread]);

  const visibleConversations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return conversations.filter((chat) => {
      if (filter === "agent" && chat.mode !== "agent") return false;
      if (filter === "human" && chat.mode !== "human") return false;
      if (filter === "unread" && !(unreadCounts[chat.id] > 0)) return false;
      if (filter === "favorites" && !favorites.includes(chat.id)) return false;
      if (!query) return true;
      return [chat.name, chat.phone, chat.last_message].some((value) =>
        value?.toLowerCase().includes(query)
      );
    });
  }, [conversations, filter, search, unreadCounts, favorites]);

  const matchingMessagesCount = useMemo(() => {
    const q = convoSearchQuery.trim().toLowerCase();
    if (!q) return 0;
    return messages.filter((m) => m.content.toLowerCase().includes(q)).length;
  }, [messages, convoSearchQuery]);

  const fetchConversations = useCallback(async () => {
    try {
      const response = await fetch("/api/conversations");
      const data: unknown = await response.json();
      if (!response.ok || !Array.isArray(data)) throw new Error("Could not load chats");
      const list = data as ConversationWithLastMessage[];

      // Detect newly updated chats during polling so notifications & unread badges work even without Realtime
      if (prevConvoUpdatedRef.current !== null) {
        for (const chat of list) {
          const prevUpdated = prevConvoUpdatedRef.current[chat.id];
          if (
            prevUpdated !== chat.updated_at &&
            chat.id !== selectedIdRef.current &&
            chat.last_message
          ) {
            setUnreadCounts((prev) => ({
              ...prev,
              [chat.id]: (prev[chat.id] || 0) + 1,
            }));
            triggerNotification(
              chat.name || chat.phone,
              chat.last_message,
              chat.id,
              `${chat.id}-${chat.updated_at}`
            );
          }
        }
      }

      const nextMap: Record<string, string> = {};
      for (const chat of list) {
        nextMap[chat.id] = chat.updated_at;
      }
      prevConvoUpdatedRef.current = nextMap;

      setConversations(list);
      setConversationsError(null);
    } catch {
      setConversationsError("Could not load chats. Check your connection and try again.");
    } finally {
      setConversationsLoading(false);
    }
  }, [triggerNotification]);

  const fetchMessages = useCallback(async (conversationId: string) => {
    try {
      const response = await fetch(`/api/conversations/${conversationId}/messages`);
      const data: unknown = await response.json();
      if (selectedIdRef.current !== conversationId) return;
      if (!response.ok || !Array.isArray(data)) throw new Error("Could not load messages");
      const serverMessages = data as Message[];
      setMessages((prev) => {
        const pendingTemp = prev.filter(
          (m) => m.id.startsWith("temp-") && m.conversation_id === conversationId
        );
        return pendingTemp.length > 0 ? [...serverMessages, ...pendingTemp] : serverMessages;
      });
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

  // Silent polling fallback (every 3s while tab is visible) so new incoming messages
  // and AI replies appear automatically even if Supabase Realtime WebSocket drops.
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchConversations();
      if (selectedIdRef.current) {
        fetchMessages(selectedIdRef.current);
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [fetchConversations, fetchMessages]);

  useEffect(() => {
    if (!selectedId) return;
    setMessagesLoading(true);
    setMessages([]);
    setMessagesError(null);
    setActionError(null);
    setConvoSearchOpen(false);
    setConvoSearchQuery("");
    setChatMenuOpen(false);
    setUnreadCounts((prev) => {
      if (!prev[selectedId]) return prev;
      const next = { ...prev };
      delete next[selectedId];
      return next;
    });
    fetchMessages(selectedId);
  }, [selectedId, fetchMessages]);

  const prevMessageCountRef = useRef(0);
  useEffect(() => {
    const grew = messages.length > prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    if (!grew && !sending) return;

    const el = canvasRef.current;
    const nearBottom =
      !el || el.scrollHeight - el.scrollTop - el.clientHeight < 240;
    if (nearBottom || sending) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, sending]);

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
  }, [input]);

  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel("realtime-messages")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          const message = payload.new as Message;
          if (message.role === "user") {
            triggerNotification(
              "New WhatsApp message",
              message.content,
              message.conversation_id,
              message.id
            );
          }
          if (message.conversation_id === selectedIdRef.current) {
            setMessages((previous) =>
              previous.some((item) => item.id === message.id)
                ? previous
                : [...previous, message]
            );
          } else if (message.role === "user") {
            setUnreadCounts((prev) => ({
              ...prev,
              [message.conversation_id]: (prev[message.conversation_id] || 0) + 1,
            }));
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
  }, [fetchConversations, supabase]);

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
      setConversations((previous) =>
        previous.map((chat) =>
          chat.id === selected.id ? { ...chat, mode: nextMode } : chat
        )
      );
      showToastMessage(
        nextMode === "human"
          ? "Human takeover active — AI replies paused for this chat"
          : "AI Agent active — automated replies resumed"
      );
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
    setEmojiPickerOpen(false);
    setAttachMenuOpen(false);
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

  function handleCanvasScroll() {
    const el = canvasRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  }

  function handleEmojiSelect(emoji: string) {
    setInput((prev) => prev + emoji);
    textareaRef.current?.focus();
  }

  const sharedMediaItems = useMemo(() => {
    return messages
      .map((m) => ({ id: m.id, media: parseMediaContent(m.content) }))
      .filter(
        (item): item is { id: string; media: NonNullable<ReturnType<typeof parseMediaContent>> } =>
          item.media !== null
      );
  }, [messages]);

  return (
    <main
      className={`wa-shell${theme === "light" ? " light" : ""}${
        selected ? " mobile-chat-open" : ""
      }`}
    >
      {/* Left Utility Rail */}
      <nav className="wa-rail" aria-label="Main navigation">
        <div className="wa-rail-top">
          <div className="wa-rail-logo" title="WhatsApp AI Agent">
            <ChatIcon name="whatsapp" size={22} />
          </div>
          <button
            className="wa-rail-btn active"
            type="button"
            aria-label="Chats"
            onClick={() => setSelectedId(null)}
            title="Chats"
          >
            <ChatIcon name="chat" size={21} />
            {totalUnread > 0 && (
              <span className="wa-rail-badge">{totalUnread > 99 ? "99+" : totalUnread}</span>
            )}
          </button>
          <button
            className="wa-rail-btn"
            type="button"
            aria-label="Broadcast & Templates"
            onClick={() => setIsBroadcastOpen(true)}
            title="Broadcast & Templates"
          >
            <ChatIcon name="broadcast" size={21} />
          </button>
          <button
            className="wa-rail-btn"
            type="button"
            aria-label="Favorites"
            onClick={() => setFilter(filter === "favorites" ? "all" : "favorites")}
            title="Starred / Favorites"
          >
            <ChatIcon name="star" size={20} />
          </button>
        </div>

        <div className="wa-rail-bottom">
          <div
            className="wa-rail-ai-status"
            title="AI Agent Online"
          >
            <ChatIcon name="robot" size={19} />
            <span className="wa-rail-ai-dot" />
          </div>
          <button
            className={`wa-rail-btn${notificationsEnabled ? " active" : ""}`}
            type="button"
            aria-label={notificationsEnabled ? "Mute notifications" : "Enable notifications"}
            onClick={toggleNotifications}
            title={notificationsEnabled ? "Notifications on" : "Notifications muted"}
          >
            <ChatIcon name="bell" size={19} />
          </button>
          <button
            className="wa-rail-btn"
            type="button"
            aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme"}
            onClick={toggleTheme}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
          >
            <ChatIcon name={theme === "dark" ? "sun" : "moon"} size={19} />
          </button>
          <button
            className="wa-rail-btn"
            type="button"
            aria-label="Refresh conversations"
            onClick={fetchConversations}
            title="Refresh"
          >
            <ChatIcon name="refresh" size={19} />
          </button>
          <span className="wa-rail-avatar" title="Phone King · WhatsApp Business">
            PK
          </span>
        </div>
      </nav>

      {/* Left Sidebar: Chat List */}
      <aside className="wa-sidebar" aria-label="Conversations">
        <div className="wa-sidebar-header">
          <div className="wa-sidebar-top">
            <div className="wa-sidebar-title-wrap">
              <h1>Chats</h1>
              <span className="wa-sidebar-brand-tag">AI Agent</span>
            </div>
            <div className="wa-sidebar-actions">
              <button
                className="wa-icon-btn"
                type="button"
                onClick={() => setIsBroadcastOpen(true)}
                aria-label="New chat or broadcast"
                title="New chat / Broadcast"
              >
                <ChatIcon name="newChat" size={20} />
              </button>
              <button
                className="wa-icon-btn"
                type="button"
                onClick={() => setSidebarMenuOpen((prev) => !prev)}
                aria-label="More options"
                title="Menu"
              >
                <ChatIcon name="menu" size={20} />
              </button>
              {sidebarMenuOpen && (
                <div className="wa-dropdown" role="menu">
                  <button
                    type="button"
                    className="wa-dropdown-item"
                    onClick={() => {
                      setSidebarMenuOpen(false);
                      setIsBroadcastOpen(true);
                    }}
                  >
                    <ChatIcon name="broadcast" size={16} />
                    <span>New broadcast</span>
                  </button>
                  <button
                    type="button"
                    className="wa-dropdown-item"
                    onClick={() => {
                      setUnreadCounts({});
                      setSidebarMenuOpen(false);
                      showToastMessage("All chats marked as read");
                    }}
                  >
                    <ChatIcon name="doubleCheck" size={16} />
                    <span>Mark all as read</span>
                  </button>
                  <button
                    type="button"
                    className="wa-dropdown-item"
                    onClick={() => {
                      setSidebarMenuOpen(false);
                      fetchConversations();
                    }}
                  >
                    <ChatIcon name="refresh" size={16} />
                    <span>Refresh chats</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <label className="wa-search-box">
            <ChatIcon name="search" size={17} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              type="search"
              placeholder="Search or start new chat"
              aria-label="Search chats"
            />
          </label>

          <div className="wa-filters" aria-label="Filter chats">
            {(
              [
                ["all", "All"],
                ["unread", "Unread"],
                ["favorites", "Favorites"],
                ["agent", "AI"],
                ["human", "Human"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`wa-filter-chip${filter === value ? " selected" : ""}`}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                <span>{label}</span>
                {value === "unread" && totalUnread > 0 && (
                  <span className="wa-filter-count">{totalUnread}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="wa-chat-list">
          {conversationsError && (
            <div className="wa-state-box" role="alert">
              <span>{conversationsError}</span>
              <button
                type="button"
                onClick={fetchConversations}
                className="wa-filter-chip selected"
              >
                Retry
              </button>
            </div>
          )}

          {conversationsLoading ? (
            <div className="wa-skeleton-list" role="status" aria-label="Loading chats">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="wa-skeleton-row">
                  <span className="wa-skeleton-avatar" />
                  <div className="wa-skeleton-lines">
                    <span className="wa-skeleton-line short" />
                    <span className="wa-skeleton-line long" />
                  </div>
                </div>
              ))}
            </div>
          ) : visibleConversations.length === 0 && !conversationsError ? (
            <div className="wa-state-box">
              <ChatIcon name={search || filter !== "all" ? "search" : "chat"} size={28} />
              <strong>
                {search || filter !== "all" ? "No matching chats" : "No conversations yet"}
              </strong>
              <span>
                {search || filter !== "all"
                  ? "Try clearing your search or switching filters."
                  : "Incoming customer messages will appear here in real time."}
              </span>
            </div>
          ) : (
            visibleConversations.map((chat) => {
              const unread = unreadCounts[chat.id] || 0;
              const isFav = favorites.includes(chat.id);
              const online = isRecentlyActive(chat.updated_at);
              return (
                <button
                  key={chat.id}
                  type="button"
                  className={`wa-chat-row${selectedId === chat.id ? " selected" : ""}`}
                  onClick={() => setSelectedId(chat.id)}
                  aria-current={selectedId === chat.id ? "true" : undefined}
                >
                  <Avatar name={chat.name} phone={chat.phone} online={online} />
                  <span className="wa-chat-meta">
                    <span className="wa-chat-row-top">
                      <span className="wa-chat-name">{chat.name || formatPhone(chat.phone)}</span>
                      <time className={`wa-chat-time${unread > 0 ? " unread" : ""}`}>
                        {formatConversationTime(chat.updated_at)}
                      </time>
                    </span>
                    <span className="wa-chat-row-bottom">
                      <span className="wa-chat-preview-wrap">
                        <span className="wa-chat-preview">
                          {formatPreview(chat.last_message, chat.phone)}
                        </span>
                      </span>
                      <span className="wa-chat-badges">
                        {isFav && (
                          <span title="Favorite" style={{ color: "#facc15", display: "inline-flex" }}>
                            <ChatIcon name="star" size={12} />
                          </span>
                        )}
                        <span
                          className={`wa-mode-pill ${chat.mode}`}
                          title={chat.mode === "agent" ? "AI Agent active" : "Human takeover"}
                        >
                          {chat.mode === "agent" ? "AI" : "Human"}
                        </span>
                        {unread > 0 && <span className="wa-unread-badge">{unread}</span>}
                      </span>
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="wa-sidebar-footer">
          <ChatIcon name="lock" size={12} />
          <span>WhatsApp Business Cloud API · {conversations.length} chats</span>
        </div>
      </aside>

      {/* Main Chat Window */}
      <section
        className="wa-chat-panel"
        aria-label={selected ? `Chat with ${selected.name || selected.phone}` : "Chat"}
      >
        {toast && (
          <div className="wa-toast" role="status">
            <span>{toast}</span>
          </div>
        )}

        {!selected ? (
          <div className="wa-welcome">
            <div className="wa-welcome-badge">
              <ChatIcon name="whatsapp" size={38} />
            </div>
            <h2>WhatsApp AI Agent</h2>
            <p>
              Select a conversation from the left to view messages, switch between automated AI
              replies and human takeover, or send a template broadcast.
            </p>
            <button
              type="button"
              className="wa-welcome-cta"
              onClick={() => setIsBroadcastOpen(true)}
            >
              <ChatIcon name="newChat" size={17} />
              <span>Start New Chat / Broadcast</span>
            </button>
            <div className="wa-welcome-footer">
              <ChatIcon name="lock" size={13} />
              <span>Connected to WhatsApp Cloud API &amp; Supabase Realtime</span>
            </div>
          </div>
        ) : (
          <>
            <header className="wa-chat-header">
              <div className="wa-chat-contact">
                <button
                  type="button"
                  className="wa-icon-btn wa-back-btn"
                  onClick={() => setSelectedId(null)}
                  aria-label="Back to chats"
                >
                  <ChatIcon name="back" size={20} />
                </button>
                <Avatar
                  name={selected.name}
                  phone={selected.phone}
                  small
                  online={isRecentlyActive(selected.updated_at)}
                />
                <div
                  className="wa-chat-contact-info cursor-pointer"
                  onClick={() => setContactInfoOpen((prev) => !prev)}
                  title="View customer info"
                >
                  <h2>{selected.name || formatPhone(selected.phone)}</h2>
                  <p className="wa-chat-contact-sub">
                    {isRecentlyActive(selected.updated_at) ? (
                      <span className="online-text">online</span>
                    ) : (
                      <span>last seen {formatConversationTime(selected.updated_at)}</span>
                    )}{" "}
                    · {formatPhone(selected.phone)}
                  </p>
                </div>
              </div>

              <div className="wa-chat-header-actions">
                <button
                  type="button"
                  className={`wa-takeover-btn ${selected.mode}`}
                  onClick={toggleMode}
                  disabled={changingMode}
                  title={
                    selected.mode === "agent"
                      ? "AI is replying — click for Human Takeover"
                      : "Human mode active — click to resume AI Agent"
                  }
                >
                  <ChatIcon name={selected.mode === "agent" ? "robot" : "person"} size={15} />
                  <span className="wa-takeover-label">
                    {selected.mode === "agent" ? "AI Active · Takeover" : "Human Mode · Resume AI"}
                  </span>
                </button>

                <button
                  type="button"
                  className="wa-icon-btn"
                  onClick={() =>
                    showToastMessage(`Voice call (${formatPhone(selected.phone)}) — use WhatsApp mobile for calls`)
                  }
                  aria-label="Voice call"
                  title="Voice call"
                >
                  <ChatIcon name="phone" size={18} />
                </button>

                <button
                  type="button"
                  className="wa-icon-btn"
                  onClick={() =>
                    showToastMessage(`Video call (${formatPhone(selected.phone)}) — use WhatsApp mobile for calls`)
                  }
                  aria-label="Video call"
                  title="Video call"
                >
                  <ChatIcon name="video" size={19} />
                </button>

                <button
                  type="button"
                  className={`wa-icon-btn${convoSearchOpen ? " active" : ""}`}
                  onClick={() => {
                    setConvoSearchOpen((prev) => !prev);
                    setConvoSearchQuery("");
                  }}
                  aria-label="Search in conversation"
                  title="Search messages"
                >
                  <ChatIcon name="search" size={18} />
                </button>

                <button
                  type="button"
                  className="wa-icon-btn"
                  onClick={() => setChatMenuOpen((prev) => !prev)}
                  aria-label="Chat menu"
                  title="Menu"
                >
                  <ChatIcon name="menu" size={19} />
                </button>

                {chatMenuOpen && (
                  <div className="wa-dropdown" role="menu">
                    <button
                      type="button"
                      className="wa-dropdown-item"
                      onClick={() => {
                        setChatMenuOpen(false);
                        setContactInfoOpen((prev) => !prev);
                      }}
                    >
                      <ChatIcon name="info" size={16} />
                      <span>{contactInfoOpen ? "Close contact info" : "Contact info"}</span>
                    </button>
                    <button
                      type="button"
                      className="wa-dropdown-item"
                      onClick={() => toggleFavorite(selected.id)}
                    >
                      <ChatIcon name="star" size={16} />
                      <span>
                        {favorites.includes(selected.id)
                          ? "Remove from Favorites"
                          : "Add to Favorites"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="wa-dropdown-item"
                      onClick={() => {
                        setChatMenuOpen(false);
                        toggleMode();
                      }}
                    >
                      <ChatIcon name={selected.mode === "agent" ? "person" : "robot"} size={16} />
                      <span>
                        {selected.mode === "agent"
                          ? "Switch to Human Takeover"
                          : "Resume AI Agent"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="wa-dropdown-item"
                      onClick={() => {
                        setChatMenuOpen(false);
                        fetchMessages(selected.id);
                      }}
                    >
                      <ChatIcon name="refresh" size={16} />
                      <span>Refresh messages</span>
                    </button>
                  </div>
                )}
              </div>
            </header>

            {convoSearchOpen && (
              <div className="wa-convo-search">
                <ChatIcon name="search" size={16} />
                <input
                  type="search"
                  value={convoSearchQuery}
                  onChange={(e) => setConvoSearchQuery(e.target.value)}
                  placeholder="Search messages in this chat…"
                  autoFocus
                />
                {convoSearchQuery.trim() && (
                  <span className="wa-convo-search-count">
                    {matchingMessagesCount} match{matchingMessagesCount === 1 ? "" : "es"}
                  </span>
                )}
                <button
                  type="button"
                  className="wa-icon-btn"
                  onClick={() => {
                    setConvoSearchOpen(false);
                    setConvoSearchQuery("");
                  }}
                  aria-label="Close search"
                >
                  <ChatIcon name="close" size={16} />
                </button>
              </div>
            )}

            <div className="wa-canvas" ref={canvasRef} onScroll={handleCanvasScroll}>
              <div className="wa-stream">
                {messagesLoading ? (
                  <div className="wa-state-box" role="status">
                    <span className="wa-spinner" />
                    <span>Loading messages…</span>
                  </div>
                ) : messagesError ? (
                  <div className="wa-state-box" role="alert">
                    <span>{messagesError}</span>
                    <button
                      type="button"
                      onClick={() => fetchMessages(selected.id)}
                      className="wa-filter-chip selected"
                    >
                      Try again
                    </button>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="wa-state-box">
                    <span>No messages in this conversation yet.</span>
                  </div>
                ) : (
                  messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const showDate =
                      !previous ||
                      new Date(previous.created_at).toDateString() !==
                        new Date(message.created_at).toDateString();
                    const media = parseMediaContent(message.content);
                    const isTemp = message.id.startsWith("temp-");
                    return (
                      <div key={message.id}>
                        {showDate && (
                          <div className="wa-date-pill">
                            <span>{formatMessageDate(message.created_at)}</span>
                          </div>
                        )}
                        <div
                          className={`wa-msg-row ${
                            message.role === "user" ? "incoming" : "outgoing"
                          }`}
                        >
                          <div className="wa-bubble">
                            {!media ? (
                              <span className="wa-msg-text">
                                {renderHighlightedText(message.content, convoSearchQuery)}
                              </span>
                            ) : (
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
                                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-black/25 hover:bg-black/35 transition-colors"
                                  >
                                    <span className="text-lg">📄</span>
                                    <span className="text-xs underline truncate max-w-[200px]">
                                      {media.name}
                                    </span>
                                  </a>
                                )}
                                {media.caption && (
                                  <span className="wa-msg-text">
                                    {renderHighlightedText(media.caption, convoSearchQuery)}
                                  </span>
                                )}
                              </div>
                            )}

                            <time className="wa-msg-meta">
                              <span>{formatTime(message.created_at)}</span>
                              {message.role === "assistant" && (
                                <span
                                  className={isTemp ? "wa-tick-sending" : "wa-tick-read"}
                                  title={isTemp ? "Sending" : "Delivered & Read"}
                                >
                                  <ChatIcon
                                    name={isTemp ? "check" : "doubleCheck"}
                                    size={15}
                                  />
                                </span>
                              )}
                            </time>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {sending && (
                  <div className="wa-msg-row outgoing">
                    <div className="wa-bubble wa-typing-bubble" aria-label="Sending">
                      <span className="wa-typing-dot" />
                      <span className="wa-typing-dot" />
                      <span className="wa-typing-dot" />
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </div>

            {showScrollBottom && (
              <button
                type="button"
                className="wa-scroll-bottom"
                onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
                aria-label="Scroll to latest message"
              >
                <ChatIcon name="chevronDown" size={20} />
              </button>
            )}

            {/* Message Composer */}
            <div className="wa-composer-wrap">
              {actionError && (
                <div className="wa-composer-error" role="alert">
                  <span>{actionError}</span>
                  <button type="button" onClick={() => setActionError(null)}>
                    ✕
                  </button>
                </div>
              )}

              {recording && (
                <div className="wa-recording-bar">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
                  <span>
                    Recording voice message ({Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, "0")}) — Click stop to send
                  </span>
                </div>
              )}

              {emojiPickerOpen && <EmojiPickerPopover onSelect={handleEmojiSelect} />}

              {attachMenuOpen && (
                <div className="wa-attach-menu" role="menu">
                  <button
                    type="button"
                    onClick={() => openFilePicker(".pdf,.doc,.docx,.xls,.xlsx,.txt")}
                    className="wa-dropdown-item"
                  >
                    <span>📄</span>
                    <span>Document</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openFilePicker("image/*,video/*")}
                    className="wa-dropdown-item"
                  >
                    <span>🖼️</span>
                    <span>Photos &amp; videos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openFilePicker("audio/*")}
                    className="wa-dropdown-item"
                  >
                    <span>🎧</span>
                    <span>Audio</span>
                  </button>
                </div>
              )}

              <form
                className="wa-composer-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  handleSend();
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                  onChange={handleFileSelect}
                  style={{ display: "none" }}
                />

                <button
                  type="button"
                  className={`wa-icon-btn${emojiPickerOpen ? " active" : ""}`}
                  onClick={() => {
                    setAttachMenuOpen(false);
                    setEmojiPickerOpen((prev) => !prev);
                  }}
                  disabled={sending || recording}
                  aria-label="Emoji picker"
                  title="Emoji"
                >
                  <ChatIcon name="smile" size={22} />
                </button>

                <button
                  type="button"
                  className={`wa-icon-btn${attachMenuOpen ? " active" : ""}`}
                  onClick={() => {
                    setEmojiPickerOpen(false);
                    setAttachMenuOpen((prev) => !prev);
                  }}
                  disabled={sending || recording}
                  aria-label="Attach file"
                  title="Attach"
                >
                  <ChatIcon name="plus" size={22} />
                </button>

                <div className="wa-composer-input-wrap">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    className="wa-composer-textarea"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        handleSend();
                      }
                    }}
                    disabled={sending || recording}
                    aria-label="Type a message"
                    placeholder={recording ? "Recording voice message..." : "Type a message"}
                  />
                </div>

                {input.trim() ? (
                  <button
                    type="submit"
                    className="wa-send-btn ready"
                    disabled={sending}
                    aria-label="Send message"
                    title="Send"
                  >
                    <ChatIcon name="send" size={22} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={toggleRecording}
                    disabled={sending}
                    className={`wa-send-btn${recording ? " recording" : ""}`}
                    aria-label={recording ? "Stop & send voice message" : "Record voice message"}
                    title={recording ? "Stop & send" : "Voice message"}
                  >
                    {recording ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="6" width="12" height="12" rx="2" />
                      </svg>
                    ) : (
                      <ChatIcon name="mic" size={22} />
                    )}
                  </button>
                )}
              </form>
            </div>
          </>
        )}
      </section>

      {selected && contactInfoOpen && (
        <aside className="wa-info-panel" aria-label="Customer information">
          <div className="wa-info-header">
            <button
              type="button"
              className="wa-icon-btn"
              onClick={() => setContactInfoOpen(false)}
              aria-label="Close contact info"
            >
              <ChatIcon name="close" size={19} />
            </button>
            <h3>Contact info</h3>
          </div>

          <div className="wa-info-section wa-info-hero">
            <span
              className="wa-info-avatar-lg"
              style={{
                backgroundColor: getAvatarColor(selected.name?.trim() || selected.phone),
              }}
            >
              {(selected.name?.trim()
                ? selected.name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join("")
                    .toUpperCase()
                : selected.phone.slice(-2))}
            </span>
            <h4 className="wa-info-name">{selected.name || formatPhone(selected.phone)}</h4>
            <p className="wa-info-phone">{formatPhone(selected.phone)}</p>
          </div>

          <div className="wa-info-section">
            <span className="wa-info-label">AI Agent &amp; Assignment</span>
            <div className="flex items-center justify-between gap-2">
              <span className="wa-info-value">
                {selected.mode === "agent"
                  ? "AI Agent replying automatically"
                  : "Human takeover active"}
              </span>
              <button
                type="button"
                className={`wa-takeover-btn ${selected.mode}`}
                onClick={toggleMode}
                disabled={changingMode}
              >
                <ChatIcon name={selected.mode === "agent" ? "robot" : "person"} size={14} />
                <span>{selected.mode === "agent" ? "Takeover" : "Resume AI"}</span>
              </button>
            </div>
          </div>

          <div className="wa-info-section">
            <span className="wa-info-label">Media, links and docs ({sharedMediaItems.length})</span>
            {sharedMediaItems.length === 0 ? (
              <span className="wa-info-phone">No media shared in this chat yet.</span>
            ) : (
              <div className="wa-info-media-grid">
                {sharedMediaItems.slice(0, 6).map(({ id, media }) => (
                  <a
                    key={id}
                    href={media.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wa-info-media-thumb"
                    title={media.name}
                  >
                    {media.type === "image" ? (
                      <img src={media.url} alt={media.name} />
                    ) : (
                      <span className="text-lg">
                        {media.type === "video" ? "🎥" : media.type === "audio" ? "🎧" : "📄"}
                      </span>
                    )}
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="wa-info-section">
            <span className="wa-info-label">Conversation details</span>
            <span className="wa-info-value">Messages loaded: {messages.length}</span>
            <span className="wa-info-phone">
              Started: {new Date(selected.created_at).toLocaleDateString()}
            </span>
          </div>

          <div className="wa-info-section">
            <button
              type="button"
              className="wa-dropdown-item"
              onClick={() => toggleFavorite(selected.id)}
            >
              <ChatIcon name="star" size={16} />
              <span>
                {favorites.includes(selected.id) ? "Remove from Favorites" : "Add to Favorites"}
              </span>
            </button>
          </div>
        </aside>
      )}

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
