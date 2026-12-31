# PortView

[PortView](https://portview.dev/) tracks Australian shares, dividends and cash.
It shows what your portfolio is worth and how much you’ve gained or lost after accounting for deposits and withdrawals.

**[Explore the demo](https://portview.dev/demo)** · [Create an account](https://portview.dev/create-account) · [Sign in](https://portview.dev/login)

The read-only demo uses fictional holdings. No sign-in required.
Try **Holdings → Losers → Westgate Stores** to compare the average cost per share with the latest price.

[![PortView demo showing portfolio value over one year, cash and the gains or losses on five holdings](docs/images/portview-demo.png)](https://portview.dev/demo)

## What you can do with an account

Verify your email to start with an empty portfolio. Please use sample data only.

- Record trades, dividends and cash transfers, or import them from CSV files.
- Compare your returns with a benchmark and see which holdings contributed most.
- Check your shares and cash against a broker statement.
- Set price alerts and schedule weekly or monthly reports.

PortView values ASX-listed shares using daily closing prices.

## Run it locally

You’ll need Python 3, Make and Docker with Compose. Start Docker, then run this from the project folder.

```sh
make preview
```

Open [localhost:4174](http://localhost:4174/) and choose **Sign in**.
Use `operations@example.com` and the temporary password shown in your terminal.
Press **Enter** in that terminal to stop the preview and discard its data.

## Documentation

Built with React, TypeScript, FastAPI and PostgreSQL.

[User guide](docs/README.md) · [Architecture](docs/architecture.md) · [Development](docs/development.md) · [Testing](docs/testing.md) · [Deployment](docs/deployment.md) · [MIT licence](LICENSE)
