import PortfolioReportCard from '../../components/PortfolioReportCard'
import HealthAlertSettings from '../health/HealthAlertSettings'
import PriceAlertEmailCard from '../watchlist/PriceAlertEmailCard'

export default function EmailPreferences({ email }: { email: string }) {
  return (
    <>
      <div id="price-alert-emails" tabIndex={-1} className="scroll-mt-4 rounded-lg">
        <PriceAlertEmailCard email={email} />
      </div>
      <HealthAlertSettings email={email} />
      <PortfolioReportCard email={email} />
    </>
  )
}
