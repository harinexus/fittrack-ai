import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

interface AlertProps {
  variant: 'error' | 'success' | 'info'
  message: string
}

const STYLES: Record<AlertProps['variant'], string> = {
  error: 'border-rose-200 bg-rose-50 text-rose-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  info: 'border-amber-200 bg-amber-50 text-amber-800',
}

export function Alert({ variant, message }: AlertProps) {
  const Icon =
    variant === 'error'
      ? AlertCircle
      : variant === 'success'
        ? CheckCircle2
        : Info

  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${STYLES[variant]}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  )
}
