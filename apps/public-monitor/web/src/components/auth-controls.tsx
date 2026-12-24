import { useState } from "react";
import { useUser, useClerk } from "@clerk/react";
import { Link } from "wouter";
import { basePath } from "./auth-provider";

export function SignOutButton() {
  const { signOut } = useClerk();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return <div>
    <button data-testid="button-sign-out" disabled={pending} className="button"
      onClick={async () => {
        setPending(true); setFailed(false);
        try { await signOut({ redirectUrl: basePath || "/" }); }
        catch { setFailed(true); setPending(false); }
      }}>{pending ? "מתנתק…" : "יציאה מהחשבון"}</button>
    {failed && <p role="alert" className="text-sm text-signal">ההתנתקות נכשלה. נסו שוב.</p>}
  </div>;
}

export function AuthControls() {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return <span role="status" className="text-xs text-muted-foreground">טוען מצב חשבון…</span>;
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    {isSignedIn ? <><Link href="/account" data-testid="link-account" className="text-link">החשבון שלי</Link><SignOutButton /></> :
      <><Link href="/sign-in" data-testid="link-sign-in" className="button">כניסה</Link>
        <Link href="/sign-up" data-testid="link-sign-up" className="button button-solid">הרשמה</Link></>}
  </div>;
}
