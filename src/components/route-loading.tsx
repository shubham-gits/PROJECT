export function RouteLoading({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
      <p role="status" className="rounded-2xl border border-slate-200 bg-white p-5 font-medium text-slate-700">
        Loading {title}…
      </p>
    </main>
  );
}
