import { useState } from "react";
import { useUser, useClerk } from "@clerk/react";
import { Link } from "wouter";
import { basePath } from "./auth-provider";

export function SignOutButton() {
  const { signOut } = useClerk();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return <div>
    <button data-testid="button-sign-out" disabled={pending} className="rounded-md border px-3 py-2 text-sm hover:bg-secondary disabled:opacity-60"
      onClick={async () => {
        setPending(true); setFailed(false);
        try { await signOut({ redirectUrl: basePath || "/" }); }
        catch { setFailed(true); setPending(false); }
      }}>{pending ? "מתנתק…" : "יציאה מהחשבון"}</button>
    {failed && <p role="alert" className="text-sm text-red-800">ההתנתקות נכשלה. נסו שוב.</p>}
  </div>;
}

export function AuthControls() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return <span role="status" className="text-xs text-muted-foreground">טוען מצב חשבון…</span>;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    {isSignedIn ? <><Link href="/account" data-testid="link-account" className="rounded-md px-3 py-2 font-medium text-primary hover:bg-secondary">החשבון שלי</Link><SignOutButton /></> :
      <><Link href="/sign-in" data-testid="link-sign-in" className="rounded-md border px-3 py-2 font-medium text-primary hover:bg-secondary">כניסה</Link>
        <Link href="/sign-up" data-testid="link-sign-up" className="rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground">הרשמה</Link></>}
  </div>;
}
