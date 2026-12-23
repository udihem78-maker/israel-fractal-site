import { useEffect, useRef, type ReactNode } from "react";
import { ClerkProvider, useClerk } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { heIL } from "@clerk/localizations";
import { shadcn } from "@clerk/themes";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";

export const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "none" as const,
  },
  variables: {
    colorPrimary: "var(--ink)", colorPrimaryForeground: "var(--bg)", colorForeground: "var(--text)", colorMutedForeground: "var(--text-muted)",
    colorDanger: "var(--signal)", colorBackground: "var(--bg)", colorInput: "var(--bg)",
    colorInputForeground: "var(--text)", colorNeutral: "var(--text)",
    fontFamily: "var(--app-font-sans)", borderRadius: "0px",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-background !shadow-none border-t-2 border-ink w-[440px] max-w-full overflow-hidden",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    socialButtonsBlockButton: "border-ink bg-background",
    formButtonPrimary: "bg-ink text-background", formFieldInput: "text-foreground border-ink",
    formFieldRow: "gap-3", main: "gap-5",
  },
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [, setLocation] = useLocation();
  return <ClerkProvider
    publishableKey={clerkPubKey}
    proxyUrl={clerkProxyUrl}
    appearance={clerkAppearance}
    localization={heIL}
    telemetry={false}
    signInUrl={`${basePath}/sign-in`}
    signUpUrl={`${basePath}/sign-up`}
    signInFallbackRedirectUrl={`${basePath}/account`}
    signUpFallbackRedirectUrl={`${basePath}/account`}
    afterSignOutUrl={basePath || "/"}
    routerPush={(to) => setLocation(stripBase(to))}
    routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
  >{children}</ClerkProvider>;
}

export function AuthCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClient = useQueryClient();
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => addListener(({ user }) => {
    const id = user?.id ?? null;
    if (previous.current !== undefined && previous.current !== id) queryClient.clear();
    previous.current = id;
  }), [addListener, queryClient]);
  return null;
}
