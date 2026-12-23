import { Link } from 'wouter';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <p className="text-sm text-muted-foreground">404</p>
      <h1 className="mt-2 text-3xl font-bold">העמוד לא נמצא</h1>
      <p className="mt-2 text-muted-foreground">ייתכן שהכתובת שגויה. אפשר לחזור לסקירה.</p>
      <Link href="/" className="mt-6 button button-solid" data-testid="link-404-home">
        חזרה לסקירה
      </Link>
    </div>
  );
}
