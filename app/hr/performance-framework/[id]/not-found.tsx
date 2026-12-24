import Link from "next/link";

export default function FrameworkNotFound() {
  return (
    <main className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <h1 className="text-2xl font-bold text-slate-950">Framework not found</h1>
      <p className="mt-2 text-sm text-slate-600">
        The framework may have been removed or you may not have access to it.
      </p>
      <Link
        href="/hr/performance-framework"
        className="mt-6 inline-flex rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800"
      >
        Back to Framework Overview
      </Link>
    </main>
  );
}
