import Link from "next/link";

export default function NotFound() {
  return (
    <article className="prose">
      <p className="kicker">404</p>
      <h1>That currency is not on the desk.</h1>
      <p>
        <Link href="/">Back to the atlas</Link>. Data by CoinGecko API.
      </p>
    </article>
  );
}
