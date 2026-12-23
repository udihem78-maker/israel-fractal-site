import { SignIn, SignUp, useUser } from "@clerk/react";
import { Link, Redirect } from "wouter";
import { basePath } from "@/components/auth-provider";
import Overview from "./overview";

export function Home() {
  const { isLoaded, isSignedIn } = useUser();
  // Public information remains visible while auth loads or is unavailable.
  return isLoaded && isSignedIn ? <Redirect to="/account" /> : <Overview />;
}

export function SignInPage() {
  return <AuthPage signUp={false} />;
}
export function SignUpPage() {
  return <AuthPage signUp />;
}
function AuthPage({ signUp }: { signUp: boolean }) {
  return <section dir="rtl" className="mx-auto max-w-xl space-y-5 px-4 py-10">
    <header className="space-y-2 text-center">
      <h1 className="text-2xl font-bold">{signUp ? "הרשמה לישראל פרקטלית" : "כניסה לישראל פרקטלית"}</h1>
      <p className="text-muted-foreground">החשבון הוא לבחירתכם. כל נתוני המעקב הציבורי זמינים גם ללא התחברות.</p>
      <p className="text-xs text-muted-foreground">פרטי ההתחברות מנוהלים באמצעות Clerk; עוגיות חיוניות משמשות לניהול ההתחברות.</p>
    </header>
    {signUp ?
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /> :
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />}
    <p className="text-center"><Link href="/directory" className="font-medium text-primary underline">המשך לעיון ללא חשבון</Link></p>
  </section>;
}

export function AccountPage() {
  const { isLoaded, isSignedIn, user } = useUser();
  if (!isLoaded) return <p role="status" className="p-8">טוען את החשבון…</p>;
  if (!isSignedIn) return <Redirect to="/" />;
  return <section className="mx-auto max-w-3xl space-y-6 px-4 py-12">
    <h1 className="text-3xl font-bold">החשבון שלי</h1>
    <div className="space-y-3 rounded-xl border bg-card p-6">
      <p>שלום, <span data-testid="user-name-display">{user.fullName || user.firstName || "ברוכים הבאים"}</span></p>
      <p>כתובת דוא״ל: <bdi data-testid="user-email-display">{user.primaryEmailAddress?.emailAddress || "לא הוגדרה"}</bdi></p>
      <p className="text-sm text-muted-foreground">החשבון אינו משנה את הגישה לנתונים הציבוריים ואינו מקנה הרשאות ניהול. אין כאן עדיין העדפות שמורות או מידע אישי נוסף.</p>
    </div>
    <div className="flex flex-wrap gap-4">
      <Link href="/directory" className="rounded-md bg-primary px-4 py-2 text-primary-foreground">למדריך הציבורי</Link>
      <Link href="/analysis" className="rounded-md border px-4 py-2 text-primary">לניתוח הכיסוי</Link>
    </div>
  </section>;
}
