import type { ReactNode } from "react";

export type ChatIconName =
  | "chat"
  | "broadcast"
  | "search"
  | "back"
  | "send"
  | "close"
  | "robot"
  | "person"
  | "lock"
  | "refresh";

const drawings: Record<ChatIconName, ReactNode> = {
  chat: <path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.9-.9L3 20.5l1.4-5.1A8.5 8.5 0 1 1 20.5 11.5Z" />,
  broadcast: <><path d="m21 3-9.5 9.5" /><path d="m21 3-6 18-3.5-8.5L3 9l18-6Z" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
  back: <><path d="m15 18-6-6 6-6" /><path d="M9 12h12" /></>,
  send: <><path d="m21 3-9.5 9.5" /><path d="m21 3-6 18-3.5-8.5L3 9l18-6Z" /></>,
  close: <><path d="M5 5 19 19" /><path d="M19 5 5 19" /></>,
  robot: <><rect x="4" y="7" width="16" height="13" rx="3" /><path d="M12 3v4M8.5 13h.01M15.5 13h.01M9 17h6" /></>,
  person: <><circle cx="12" cy="8" r="3.5" /><path d="M5.5 20a6.5 6.5 0 0 1 13 0" /></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 6.7" /><path d="M20 4v7h-7" /></>,
};

export default function ChatIcon({
  name,
  size = 20,
}: {
  name: ChatIconName;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawings[name]}
    </svg>
  );
}
