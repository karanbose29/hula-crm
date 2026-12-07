export interface LegacyCurrencyValue {
  amount: string;
  currency: string;
  fx_rate_to_usd: string | null;
  fx_rate_date: string | null;
  fx_source: string;
}
