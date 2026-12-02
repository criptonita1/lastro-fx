import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });
const serif = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: { default: "Lastro FX", template: "%s · Lastro FX" },
  description:
    "An atlas of non-USD stablecoins on Solana: how much exists, how much the book can absorb, and whether the peg holds against the ECB reference rate.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body>
        <div className="ledger">
          <div className="rail" aria-hidden />
          <div>
            <div className="frame">
              <header className="mast">
                <Link className="brand" href="/">
                  <strong>Lastro <em>FX</em></strong>
                  <span>Non-USD stables on Solana</span>
                </Link>
                <nav>
                  <Link href="/">Desk</Link>
                  <Link href="/method">Method</Link>
                  <Link href="/snapshot">Snapshot</Link>
                </nav>
              </header>
              <main>{children}</main>
              <footer className="site-foot">
                <p>
                  <strong>Data by CoinGecko API.</strong> On-chain pools and candles via GeckoTerminal when a keyed CoinGecko on-chain call is not configured. Executable prices via Jupiter quotes with no taker. FX via Frankfurter&apos;s republish of ECB reference rates. Lastro means the collateral behind a coin. This desk does not move funds.
                </p>
              </footer>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
