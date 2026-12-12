"use client";
import { Loader2 } from "lucide-react";
import { ChatApp } from "@/components/ChatApp";
import { ChatProvider } from "@/hooks/useChat";
import { useRequireAuth } from "@/hooks/useAuth";

export default function ChatPage() {
  const { user, loading } = useRequireAuth();
  if (loading || !user) return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-signal" aria-label="Loading" /></div>;
  return <ChatProvider><ChatApp /></ChatProvider>;
}
