import { type LEGAL_PAGES, ROUTES } from '../../routes'

export type LegalPath = (typeof LEGAL_PAGES)[number]['path']

interface LegalDocument {
  title: string
  updated: string
  summary: string
  sections: { id: string; heading: string; email?: string; paragraphs: string[] }[]
}

export const documents: Record<LegalPath, LegalDocument> = {
  [ROUTES.privacy]: {
    title: 'Privacy Policy',
    updated: '2026-12-31',
    summary:
      'Use fictional portfolio data only. Explore demo opens a read-only sample portfolio without an account. Never enter real client details, account numbers or confidential research.',
    sections: [
      {
        id: 'accounts',
        heading: 'Accounts and sign-in',
        paragraphs: [
          'To create an account, enter an email address you control. PortView stores the address, a hash of the verification link token and its expiry. The link expires in 30 minutes. PortView removes the pending request when you finish registration and clears expired requests daily.',
          'PortView uses your name, email address and role to manage access. It stores passwords and recovery codes as one-way hashes. If you register a passkey, it stores the public key and the label you give it.',
          'PortView uses IP addresses to limit repeated requests. It records session times and a short browser and operating system label to help you recognise sign-ins.',
        ],
      },
      {
        id: 'files',
        heading: 'Imports and portfolio access',
        paragraphs: [
          'Previewing a trade, income or cash CSV sends the file to the server for checks. Confirming the import adds entries to your portfolio. Accounts created through this site have their own records and audit history. Team accounts share a portfolio. Both use the same security catalogue and market prices.',
          'Broker reconciliation runs in your browser tab. PortView does not upload your broker file or the cash figure you enter for comparison.',
          'Research uploads make the filename, title, uploader and extracted text searchable by other users with library access.',
        ],
      },
      {
        id: 'services',
        heading: 'Service providers and AI',
        paragraphs: [
          'Hosting and database providers process account and portfolio records. When email is enabled, a mail provider handles addresses and messages for email verification, account security, alerts and scheduled reports. Optional error monitoring sends technical details to Sentry.',
          'If you use the assistant with a team account, the AI provider (Anthropic by default) can receive your question, conversation history, portfolio figures and relevant research excerpts. Optional LangSmith tracing can record these exchanges for troubleshooting. Searching the research library alone does not contact the chat model.',
          'Depending on the services enabled and their locations, providers may process information outside Australia.',
        ],
      },
      {
        id: 'cookies',
        heading: 'Cookies',
        paragraphs: [
          'A session cookie keeps you signed in until you sign out or the session expires. The default session lasts eight hours.',
          'On personal accounts, a separate cookie can recognise your browser for sign-in alerts for up to 90 days after the last sign-in. It can remain after sign-out but cannot sign you in. Clearing site cookies removes it. PortView does not set advertising cookies.',
        ],
      },
      {
        id: 'retention',
        heading: 'What stays after sign-out',
        paragraphs: [
          'PortView keeps personal account security activity for 90 days. Signing out leaves saved settings, notifications, conversations, research and portfolio records in the database. Anyone using the same demo login may see activity saved to that account.',
          'Voiding a transaction or rolling back an import can leave an audit record. Files you download stay on your device until you remove them.',
        ],
      },
      {
        id: 'contact',
        heading: 'Privacy requests and complaints',
        email: 'privacy@portview.dev',
        paragraphs: [
          'Email us with a privacy question or complaint. You can ask to see, correct or remove your information, or request that we delete your account. We may need to verify your identity first.',
          'If you received a team login, you can also contact the person who provided it.',
          'If you shared real data by mistake, report where and when it happened as soon as possible. Do not send passwords, recovery codes or copies of financial records.',
        ],
      },
    ],
  },
  [ROUTES.terms]: {
    title: 'Terms of Use',
    updated: '2026-12-28',
    summary:
      'PortView is a personal project for exploring a fictional fund. These terms cover the public demo, personal portfolios and team accounts.',
    sections: [
      {
        id: 'access',
        heading: 'Using your account',
        paragraphs: [
          'Register with an email address you control or use an account provided to you. Keep personal sign-in details and recovery codes private. Sign out on shared devices and tell the site operator if you suspect someone else has used your account.',
        ],
      },
      {
        id: 'content',
        heading: 'What you can share',
        paragraphs: [
          'Use sample data and only upload material you have permission to share. Keep real portfolio records, personal details and confidential information out of imports, notes, research and assistant conversations.',
          'On a team account, changes to the shared portfolio affect other team members. Check previews before confirming an import, correction or rollback.',
        ],
      },
      {
        id: 'conduct',
        heading: 'Respect other users',
        paragraphs: [
          'Do not bypass access controls, attempt to read another person’s private information, disrupt the service or upload harmful files. Access may be restricted to protect the service or its users.',
        ],
      },
      {
        id: 'availability',
        heading: 'Availability and changes',
        paragraphs: [
          'Features, access and sample records may change or be reset without notice. Keep your own copies of anything you need. Do not use PortView as a broker, a permanent record or the basis for a financial decision.',
          'Nothing in these terms limits rights or remedies that cannot be excluded under Australian law.',
        ],
      },
    ],
  },
  [ROUTES.disclaimer]: {
    title: 'Financial Disclaimer',
    updated: '2026-12-28',
    summary:
      'PortView demonstrates portfolio analytics. It does not provide personal financial, investment, tax or legal advice.',
    sections: [
      {
        id: 'simulation',
        heading: 'A simulated portfolio',
        paragraphs: [
          'The fund is fictional. Recording a trade, deposit or withdrawal changes only the records in your PortView portfolio. PortView cannot place an order, move money or connect to your brokerage account.',
        ],
      },
      {
        id: 'prices',
        heading: 'Prices and calculations',
        paragraphs: [
          'PortView uses daily closing prices. Prices may be delayed, missing or incorrect. Missing trades, cash movements, fees or income can change valuations and returns. Figures in different currencies are not converted automatically.',
        ],
      },
      {
        id: 'results',
        heading: 'Interpreting results',
        paragraphs: [
          'Past performance does not predict future returns. Scenarios, allocation previews and watchlist alerts illustrate how the demo works. Do not treat them or AI responses as recommendations to buy, hold or sell a security.',
        ],
      },
      {
        id: 'decisions',
        heading: 'Before making a decision',
        paragraphs: [
          'AI responses can contain errors, even when they cite research. Check original sources and official broker statements. Speak to a licensed financial adviser about your circumstances before making investment decisions.',
        ],
      },
    ],
  },
}
