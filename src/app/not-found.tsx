import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
      <section className="max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-3xl font-semibold tracking-tight">Page unavailable</h1>
        <p className="text-slate-600">Check the address or return to the home page.</p>
        <Link href="/" className="action-primary">Go to home</Link>
      </section>
    </main>
  );
}
