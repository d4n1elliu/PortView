import type { Permission, Role, User } from '../api/types'

export const ROLE_LABELS: Record<Role, string> = {
  operations: 'Operations',
  portfolio_manager: 'Portfolio Manager',
  analyst: 'Analyst',
  personal: 'Personal',
}

const PERMISSION_LABELS: Record<Permission, string> = {
  manage_securities: 'Manage the security catalogue',
  import_trades: 'Manage trades, income, cash and corporate actions',
  manage_targets: 'Manage allocation targets',
  export_ledgers: 'Export cash transfers and income payments',
  export_statements: 'Export statement positions and broker differences',
  export_trades: 'Export trades',
  upload_research: 'Upload research',
}

export function can(user: User | null, permission: Permission): boolean {
  return user !== null && user.permissions.includes(permission)
}

export function allowedActions(user: User): string {
  const viewing = user.role === 'personal' ? 'View your personal portfolio' : 'View everything'
  const actions = [viewing, ...user.permissions.map((held) => PERMISSION_LABELS[held])]
  return actions.join(', ')
}
