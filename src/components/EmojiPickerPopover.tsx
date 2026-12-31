"use client";

import { useState } from "react";

const EMOJI_CATEGORIES: Array<{ label: string; icon: string; emojis: string[] }> = [
  {
    label: "Smileys",
    icon: "😀",
    emojis: [
      "😀", "😃", "😄", "😁", "😅", "😂", "🤣", "😊",
      "😇", "🙂", "😉", "😍", "🥰", "😘", "😋", "😎",
      "🤩", "🥳", "🤔", "🤗", "😌", "😔", "😢", "😭",
      "😤", "😮", "🤯", "😴", "🙏", "👍", "👎", "👏",
    ],
  },
  {
    label: "Business",
    icon: "📱",
    emojis: [
      "📱", "📲", "💻", "⌚", "🎧", "🔋", "📦", "🚚",
      "🛒", "💳", "💰", "🏷️", "🔥", "⭐", "✨", "✅",
      "❌", "⚠️", "📌", "📍", "📞", "💬", "📢", "🎉",
    ],
  },
  {
    label: "Gestures",
    icon: "👋",
    emojis: [
      "👋", "🤚", "🖐️", "✋", "👌", "🤌", "✌️", "🤞",
      "🤟", "🤙", "👈", "👉", "👆", "👇", "☝️", "💪",
      "🤝", "🙌", "🫶", "❤️", "💚", "💙", "🖤", "💯",
    ],
  },
];

export default function EmojiPickerPopover({
  onSelect,
}: {
  onSelect: (emoji: string) => void;
}) {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div className="wa-emoji-popover" role="dialog" aria-label="Emoji picker">
      <div className="wa-emoji-tabs">
        {EMOJI_CATEGORIES.map((cat, idx) => (
          <button
            key={cat.label}
            type="button"
            className={`wa-emoji-tab${activeTab === idx ? " active" : ""}`}
            onClick={() => setActiveTab(idx)}
            title={cat.label}
          >
            <span>{cat.icon}</span>
            <span className="wa-emoji-tab-label">{cat.label}</span>
          </button>
        ))}
      </div>
      <div className="wa-emoji-grid">
        {EMOJI_CATEGORIES[activeTab].emojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="wa-emoji-item"
            onClick={() => onSelect(emoji)}
            aria-label={`Insert ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
