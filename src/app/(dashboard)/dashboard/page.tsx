import { ProtectedRoute } from "@/components/auth/protected-route"
import { SectionCards } from "@/components/section-cards"
import { ExpiringLicenses } from "@/components/dashboard/expiring-licenses"

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <div className="flex flex-col gap-6">
        <SectionCards />
        <ExpiringLicenses />
      </div>
    </ProtectedRoute>
  )
}
