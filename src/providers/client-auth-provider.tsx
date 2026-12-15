"use client";

import type { Session, User } from "@/lib/auth";
import { authClient } from "@/lib/auth/client";
import { useRouter } from "next/navigation";
import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type AuthContextValue = {
  isAuthenticated: boolean;
  session?: Session;
  user?: User;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
export const useAuth = () => {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth must be used within <AuthProvider>");
  return v;
};

export default function ClientAuthProvider({
  initialSession,
  children,
}: {
  initialSession?: Session;
  children: React.ReactNode;
}) {
  const router = useRouter();

  const { data: liveSession, isPending, error } = authClient.useSession();
  const [settled, setSettled] = useState({
    bootstrapped: initialSession !== undefined,
    session: initialSession,
  });
  const nextSession = liveSession ?? undefined;
  if (
    !isPending &&
    (!settled.bootstrapped || settled.session !== nextSession)
  ) {
    setSettled({ bootstrapped: true, session: nextSession });
  }
  const { bootstrapped } = settled;
  const session = isPending ? settled.session : nextSession;
  const previousSession = useRef({
    session: initialSession,
    bootstrapped: initialSession !== undefined,
  });
  useEffect(() => {
    if (isPending) return;
    if (
      previousSession.current.bootstrapped &&
      previousSession.current.session !== nextSession
    )
      router.refresh();
    previousSession.current.session = nextSession;
    previousSession.current.bootstrapped = true;
  }, [router, isPending, nextSession, previousSession]);

  // Memoize context value to avoid repaints
  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated: !!session,
      session,
      user: session?.user,
    }),
    [session],
  );

  // While page is loading
  if (!bootstrapped && isPending) {
    return <div>Loading...</div>;
  }

  if (!session && error) {
    console.warn("Better-Auth session error:", error);
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
