import { lazy, Suspense, type ReactNode } from "react";
import NotFound from "@/pages/not-found";
import Overview from "@/pages/overview";

// Sign-in is optional. Without a publishable key at build time the site has no
// accounts or sign-in links, and the Clerk code is never downloaded.
export const authEnabled = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

const provider = () => import("./auth-provider");
const pages = () => import("@/pages/auth");
const Provider = lazy(() => provider().then((m) => ({ default: m.AuthProvider })));
const CacheInvalidator = lazy(() => provider().then((m) => ({ default: m.AuthCacheInvalidator })));
const Controls = lazy(() => import("./auth-controls").then((m) => ({ default: m.AuthControls })));
const EnabledHome = lazy(() => pages().then((m) => ({ default: m.Home })));
const EnabledSignIn = lazy(() => pages().then((m) => ({ default: m.SignInPage })));
const EnabledSignUp = lazy(() => pages().then((m) => ({ default: m.SignUpPage })));
const EnabledAccount = lazy(() => pages().then((m) => ({ default: m.AccountPage })));

const loading = <p role="status" className="p-8">טוען…</p>;

export function AuthProvider({ children }: { children: ReactNode }) {
  return authEnabled ? <Suspense fallback={loading}><Provider>{children}</Provider></Suspense> : children;
}
export function AuthCacheInvalidator() {
  return authEnabled ? <Suspense><CacheInvalidator /></Suspense> : null;
}
export function AuthControls() {
  return authEnabled ? <Suspense><Controls /></Suspense> : null;
}
export function Home() {
  return authEnabled ? <Suspense fallback={<Overview />}><EnabledHome /></Suspense> : <Overview />;
}
export function SignInPage() {
  return authEnabled ? <Suspense fallback={loading}><EnabledSignIn /></Suspense> : <NotFound />;
}
export function SignUpPage() {
  return authEnabled ? <Suspense fallback={loading}><EnabledSignUp /></Suspense> : <NotFound />;
}
export function AccountPage() {
  return authEnabled ? <Suspense fallback={loading}><EnabledAccount /></Suspense> : <NotFound />;
}
