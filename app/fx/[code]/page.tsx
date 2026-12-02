import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Desk } from "@/components/desk";
import { getRecordedAtlas } from "@/lib/atlas";
import { deskByCode } from "@/lib/select";

export function generateStaticParams() {
  return getRecordedAtlas().currencies.map((desk) => ({ code: desk.code.toLowerCase() }));
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const desk = deskByCode(getRecordedAtlas().currencies, code);
  return { title: desk ? `${desk.code} ${desk.name}` : code.toUpperCase() };
}

export default async function CurrencyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const atlas = getRecordedAtlas();
  const desk = deskByCode(atlas.currencies, code);
  if (!desk) notFound();
  return <Desk initial={atlas} view="desk" code={desk.code} />;
}
