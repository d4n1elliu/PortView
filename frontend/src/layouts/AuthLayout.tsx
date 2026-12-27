import type { ReactNode } from 'react'

import Card from '../components/ui/Card'
import PageLayout from './PageLayout'

interface AuthLayoutProps {
  title: string
  children: ReactNode
}

export default function AuthLayout({ title, children }: AuthLayoutProps) {
  return (
    <PageLayout>
      <div className="mx-auto mt-12 max-w-md">
        <Card title={title}>{children}</Card>
      </div>
    </PageLayout>
  )
}
