// Keep these types in sync with backend/app/schemas.

/** One page of a list. */
export interface Page<T> {
  items: T[]
  /** Number of items in the whole list, not just on this page. */
  total: number
  limit: number
  offset: number
}

export interface ImportResult {
  imported: number
}

/** One problem in an uploaded CSV. The header is row 1. */
export interface ImportRowError {
  row: number
  column: string
  message: string
}

export interface Security {
  id: number
  ticker: string
  name: string
  sector: string
  asset_class: string
  currency: string
}

export interface SecurityPrice {
  /** Date only, as "YYYY-MM-DD". */
  date: string
  close: string
}

/** The position in one security. Decimals arrive as text, like Trade. */
export interface Holding {
  ticker: string
  security_name: string
  sector: string
  asset_class: string
  currency: string
  quantity: string
  /** Null when nothing is held. */
  average_cost: string | null
  cost_basis: string
  realised_pnl: string
  cash_income: string
  /** Units sold that were never held. */
  oversold_quantity: string
  price_status: 'current' | 'stale' | 'missing' | null
  // The fields below are null when the position is closed or has no stored price.
  last_price: string | null
  /** Date only, as "YYYY-MM-DD". */
  price_date: string | null
  market_value: string | null
  unrealised_pnl: string | null
  /** A fraction, such as "0.088552" for 8.86%. */
  unrealised_return: string | null
  /** Share of the market value of priced positions. */
  weight: string | null
}

/** The value of the open positions at the end of one date. */
export interface PortfolioHistoryPoint {
  /** Date only, as "YYYY-MM-DD". */
  date: string
  market_value: string
  cost_basis: string
  unrealised_pnl: string
}

export type PerformancePeriod = '1m' | '3m' | 'ytd' | '1y' | 'inception'

export interface PortfolioValuePoint {
  date: string
  holdings: string | null
  cash: string | null
  total: string | null
  deposits: string
  withdrawals: string
  net_deposits: string
  stale: boolean
}

export interface InvestorFlow {
  date: string
  kind: 'opening' | 'deposit' | 'withdrawal' | 'closing'
  amount: string
}

export interface ReturnRate {
  period_return: string | null
  annualised: string | null
  reason: string | null
}

export interface PortfolioReturns {
  start_date: string | null
  end_date: string | null
  money_weighted: ReturnRate
  time_weighted: ReturnRate
  flows: InvestorFlow[]
}

export interface PortfolioValueHistory {
  currency: string
  period: PerformancePeriod
  as_of: string
  opening_value: string | null
  deposits: string
  withdrawals: string
  investment_change: string | null
  cash_incomplete_from: string | null
  points: PortfolioValuePoint[]
  returns: PortfolioReturns | null
}

export interface PeriodReturn {
  period: PerformancePeriod
  /** A fraction, such as "0.088552" for 8.86%. Null when the history starts after the period. */
  portfolio_return: string | null
  /** The date the return is measured from. Null when there is no return. */
  start_date: string | null
  benchmark_return: string | null
}

export interface GrowthPoint {
  /** Date only, as "YYYY-MM-DD". */
  date: string
  /** What 1 invested at the start is worth at the end of this date. */
  portfolio: string
  benchmark: string | null
}

export type ReturnBasis = 'price' | 'total'

export interface ReturnAttribution {
  price_return: string
  income_contribution: string
  cash_income: string
}

export interface Contribution {
  sector: string
  contribution: string
  cash_income: string | null
}

export interface HoldingContribution extends Contribution {
  ticker: string
  closed: boolean
}

export interface ContributionReport {
  basis: ReturnBasis
  period: PerformancePeriod
  currency: string | null
  start_date: string | null
  as_of: string | null
  portfolio_return: string | null
  holdings: HoldingContribution[]
  sectors: Contribution[]
  unpriced: string[]
  carried_forward: string[]
}

export interface RiskMetrics {
  annualised_volatility: string | null
  max_drawdown: string
  current_drawdown: string
  current_peak_date: string
  current_drawdown_days: number
  peak_date: string | null
  trough_date: string | null
  recovery_date: string | null
  recovery_days: number | null
  duration_days: number | null
}

export interface RiskReport {
  period: PerformancePeriod
  basis: ReturnBasis
  start_date: string | null
  as_of: string | null
  observations: number
  sparse_history: boolean
  portfolio: RiskMetrics | null
  benchmark: RiskMetrics | null
  benchmark_ticker: string | null
  drawdowns: { as_of: string; portfolio: string; benchmark: string | null }[]
}

export interface PortfolioPerformance {
  currency?: string | null
  attribution?: Partial<Record<PerformancePeriod, ReturnAttribution>>
  pending_income?: string
  excluded_income?: string
  /** The latest priced date, or null when there is no history. */
  as_of: string | null
  benchmark: string | null
  periods: PeriodReturn[]
  growth: GrowthPoint[]
}

export type Role = 'operations' | 'portfolio_manager' | 'analyst'

export type Permission =
  | 'import_trades'
  | 'export_trades'
  | 'upload_research'
  | 'manage_targets'
  | 'export_statements'
  | 'manage_securities'

export interface User {
  email: string
  name: string
  role: Role
  permissions: Permission[]
  ai_enabled: boolean
}

export interface AiUsage {
  requests_used: number
  requests_limit: number
  tokens_used: number
  tokens_limit: number
}

export type ChatRole = 'user' | 'assistant'

export type ToolCallStatus = 'running' | 'done' | 'failed'

export interface ToolCall {
  id: string
  name: string
  input: string
  output: string | null
  status: ToolCallStatus
}

export interface ChatSource {
  source: number
  document_id: number
  chunk: number
  title: string
  ticker: string
  document_date: string
}

export interface ChatMessage {
  id: string
  role: ChatRole
  text: string
  toolCalls: ToolCall[]
  sources: ChatSource[]
}

export type ChatEvent =
  | { type: 'conversation'; id: string; title: string }
  | { type: 'text'; text: string }
  | { type: 'tool_call'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; id: string; output: string; failed: boolean }
  | { type: 'sources'; sources: ChatSource[] }
  | { type: 'done' }
  | { type: 'error'; message: string }

export type StoredTurn = { role: 'user'; text: string } | { role: 'assistant'; events: ChatEvent[] }

export interface Conversation {
  id: string
  title: string
  updated_at: string
}

export interface ConversationDetail extends Conversation {
  turns: StoredTurn[]
}

export type TradeSide = 'BUY' | 'SELL'

export type TradeSortKey = 'trade_date' | 'ticker' | 'side' | 'quantity' | 'price' | 'fees'

export interface Trade {
  revision: number
  voided_at: string | null
  id: number
  /** Date only, as "YYYY-MM-DD". */
  trade_date: string
  ticker: string
  security_name: string
  currency: string
  side: TradeSide
  // Decimals arrive as text such as "45.250000" to keep their precision.
  quantity: string
  price: string
  fees: string
  created_at: string
}

export type TradeFields = Pick<
  Trade,
  'trade_date' | 'ticker' | 'side' | 'quantity' | 'price' | 'fees'
>

export interface EntryPreview {
  currency: string
  gross: string
  cash_change: string
  saved_matches: number
  review: string
}

export interface PreviewRow {
  trade: TradeFields & { row_number: number }
  currency: string
  selected: boolean
  saved_matches: number
  repeats_row: number | null
}

export interface TradePreview {
  rows: PreviewRow[]
  buys: number
  sells: number
  fees: Record<string, string>
  review: string
  errors: ImportRowError[]
}

export interface LedgerEvent {
  id: number
  action: string
  entity_id: number
  actor: string
  created_at: string
  reason: string | null
  before: Record<string, string | number | null> | null
  after: Record<string, string | number | null> | null
}

export interface ImportBatch {
  revision: number
  rolled_back_at: string | null
  id: number
  file_name: string
  row_count: number
  imported_by: string
  created_at: string
}

export interface ResearchDocument {
  id: number
  title: string
  file_name: string
  ticker: string
  document_date: string
  chunk_count: number
  uploaded_by: string
  created_at: string
}

export interface ResearchChunk {
  id: number
  position: number
  text: string
}

export interface ResearchDocumentDetail extends ResearchDocument {
  chunks: ResearchChunk[]
}
