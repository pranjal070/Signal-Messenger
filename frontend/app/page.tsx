"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!loading) router.replace(user ? "/chat" : "/login"); }, [loading, user, router]);
  return <div className="flex h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-signal" /></div>;
}
