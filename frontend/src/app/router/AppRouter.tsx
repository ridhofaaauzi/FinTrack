import { Route, Routes } from 'react-router-dom';

function SetupHomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          MVP Setup Ready
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          FinTrack
        </h1>
        <p className="mt-2 text-slate-600">
          Personal finance tracking, payday-oriented budget planning, and dynamic daily safe limit.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">Architecture</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">Modular Monolith</p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">Backend</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">Go + PostgreSQL + SQLC</p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
            <p className="text-xs font-medium text-slate-500">Currency</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">IDR (Integer Minor Units)</p>
          </div>
        </div>
      </div>
    </main>
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<SetupHomePage />} />
    </Routes>
  );
}
