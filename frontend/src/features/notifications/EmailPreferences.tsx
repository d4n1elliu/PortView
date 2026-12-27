import PortfolioReportCard from '../../components/PortfolioReportCard'
import HealthAlertSettings from '../health/HealthAlertSettings'
import PriceAlertEmailCard from '../watchlist/PriceAlertEmailCard'

export default function EmailPreferences({ email }: { email: string }) {
  return (
    <>
      <PriceAlertEmailCard email={email} />
      <HealthAlertSettings email={email} />
      <PortfolioReportCard email={email} />
    </>
  )
}
