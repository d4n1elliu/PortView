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
      <div className="mx-auto mt-4 max-w-md sm:mt-12">
        <Card title={title} heading="h1">
          {children}
        </Card>
      </div>
    </PageLayout>
  )
}
