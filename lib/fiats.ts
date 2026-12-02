export type FiatMeta = {
  code: string;
  name: string;
  unit: string;
  categoryId: string | null;
};

export const FIATS: FiatMeta[] = [
  { code: "BRL", name: "Brazilian real", unit: "R$", categoryId: null },
  { code: "EUR", name: "Euro", unit: "€", categoryId: "eur-stablecoin" },
  { code: "MXN", name: "Mexican peso", unit: "MX$", categoryId: "mxn-stablecoin" },
  { code: "GBP", name: "British pound", unit: "£", categoryId: "gbp-stablecoin" },
  { code: "JPY", name: "Japanese yen", unit: "¥", categoryId: "jpy-stablecoin" },
  { code: "TRY", name: "Turkish lira", unit: "₺", categoryId: "try-stablecoins" },
  { code: "CHF", name: "Swiss franc", unit: "CHF ", categoryId: "chf-stablecoin" },
  { code: "AUD", name: "Australian dollar", unit: "A$", categoryId: "aud-stablecoin" },
  { code: "SGD", name: "Singapore dollar", unit: "S$", categoryId: "sgd-stablecoin" },
  { code: "IDR", name: "Indonesian rupiah", unit: "Rp", categoryId: "idr-stablecoin" },
  { code: "KRW", name: "South Korean won", unit: "₩", categoryId: "krw-stablecoin" },
  { code: "CNY", name: "Chinese yuan", unit: "CN¥", categoryId: "cny-stablecoin" },
  { code: "RUB", name: "Russian ruble", unit: "₽", categoryId: "rub-stablecoin" },
  { code: "AED", name: "UAE dirham", unit: "AED ", categoryId: "aed-stablecoin" },
  { code: "HKD", name: "Hong Kong dollar", unit: "HK$", categoryId: "hkd-stablecoin" },
  { code: "ILS", name: "Israeli shekel", unit: "₪", categoryId: "ils-stablecoin" },
];

export const FIAT_BY_CODE = Object.fromEntries(FIATS.map((f) => [f.code, f])) as Record<
  string,
  FiatMeta
>;

export const CATEGORY_TO_FIAT = Object.fromEntries(
  FIATS.filter((f) => f.categoryId).map((f) => [f.categoryId as string, f.code]),
) as Record<string, string>;

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export const PEG_THRESHOLD = -0.01;
