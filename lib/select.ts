import type { CurrencyDesk, Instrument } from "./types";

export function primaryInstrument(desk: CurrencyDesk): Instrument | null {
  return desk.instruments.find((i) => i.key === desk.primaryKey) ?? desk.instruments[0] ?? null;
}

export function deskByCode<T extends { code: string }>(rows: T[], code: string): T | null {
  return rows.find((row) => row.code.toLowerCase() === code.toLowerCase()) ?? null;
}
