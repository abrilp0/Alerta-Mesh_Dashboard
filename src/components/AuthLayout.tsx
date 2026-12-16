import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useAuth } from "@/hooks/useAuth";
import { LOGIN_PATH } from "@/const";
import { AuthLayoutSkeleton } from "./AuthLayoutSkeleton";

export default function AuthLayout({ children }: { children: ReactNode }) {
  const { isLoading, user } = useAuth();
  if (isLoading) return <AuthLayoutSkeleton />;
  if (!user) return <Navigate to={LOGIN_PATH} replace />;
  return <>{children}</>;
}
