import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/Button'

export default function NotFoundPage() {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center p-6 text-center">
      <div className="synapse-card max-w-md p-8 space-y-4">
        <div className="synapse-neu mx-auto flex h-12 w-12 items-center justify-center text-amber-500">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">404 — Route Not Found</h1>
        <p className="text-xs text-[#64748B] leading-relaxed">
          The requested Synapse resource or node view could not be located in the cluster router.
        </p>
        <Button onClick={() => navigate('/')}>
          <ArrowLeft className="h-4 w-4" />
          Return to Overview
        </Button>
      </div>
    </div>
  )
}
