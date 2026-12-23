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
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#174ba1", colorForeground: "#172b4d", colorMutedForeground: "#526279",
    colorDanger: "#b42318", colorBackground: "#ffffff", colorInput: "#ffffff",
    colorInputForeground: "#172b4d", colorNeutral: "#172b4d",
    fontFamily: "'Heebo', sans-serif", borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-white rounded-2xl w-[440px] max-w-full overflow-hidden",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-slate-900", headerSubtitle: "text-slate-600",
    socialButtonsBlockButtonText: "text-slate-900", formFieldLabel: "text-slate-900",
    footerActionLink: "text-blue-800", footerActionText: "text-slate-600",
    dividerText: "text-slate-600", identityPreviewEditButton: "text-blue-800",
    formFieldSuccessText: "text-green-800", alertText: "text-red-800",
    logoBox: "justify-center", logoImage: "h-12 w-auto",
    socialButtonsBlockButton: "border-slate-300 bg-white",
    formButtonPrimary: "bg-blue-800 text-white", formFieldInput: "text-slate-900 border-slate-300",
    footerAction: "bg-slate-50", dividerLine: "bg-slate-200", alert: "bg-red-50",
    otpCodeFieldInput: "text-slate-900 border-slate-300", formFieldRow: "gap-3", main: "gap-5",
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
