/**
 * Passthrough layout — the parent inteligencia/layout.tsx
 * already provides the full-height ChatLayout when on /inteligencia/chat.
 */
export default function IntelChatLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
