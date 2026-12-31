import { Link } from 'react-router-dom'
import { ArrowLeft, Clock3, type LucideIcon } from 'lucide-react'

interface ModuleRoadmapPageProps {
  title: string
  phase: string
  summary: string
  capabilities: string[]
  icon: LucideIcon
}

export function ModuleRoadmapPage({
  title,
  phase,
  summary,
  capabilities,
  icon: Icon,
}: ModuleRoadmapPageProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {title}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                  <Clock3 className="h-3.5 w-3.5" />
                  {phase} — Planned
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-500">{summary}</p>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>

        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
          <h2 className="text-sm font-semibold text-slate-800">
            Planned Module Scope ({phase})
          </h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            {capabilities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
