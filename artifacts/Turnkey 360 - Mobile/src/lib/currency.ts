export interface CurrencyTenantConfig {
  currency?: string;
  currencySymbol?: string;
  locale?: string;
  taxConfig?: {
    taxSystem?: string;
    taxLabel?: string;
    taxIdLabel?: string;
    defaultTaxRate?: number;
    retentionRate?: number;
    secondaryTaxLabel?: string;
    retentionFormLabel?: string;
    countryCode?: string;
  };
}

export interface CountryCurrencyPreset {
  countryCode: string;
  countryName: string;
  currency: string;
  symbol: string;
  locale: string;
  timezone: string;
  taxSystem: string;
  taxLabel: string;
  taxIdLabel: string;
  defaultTaxRate: number;
}

export const COUNTRY_CURRENCY_PRESETS: CountryCurrencyPreset[] = [
  { countryCode: "IN", countryName: "India", currency: "INR", symbol: "₹", locale: "en-IN", timezone: "Asia/Kolkata", taxSystem: "GST", taxLabel: "GST", taxIdLabel: "GSTIN", defaultTaxRate: 18 },
  { countryCode: "US", countryName: "United States", currency: "USD", symbol: "$", locale: "en-US", timezone: "America/New_York", taxSystem: "Sales Tax", taxLabel: "Sales Tax", taxIdLabel: "EIN / Tax ID", defaultTaxRate: 8 },
  { countryCode: "GB", countryName: "United Kingdom", currency: "GBP", symbol: "£", locale: "en-GB", timezone: "Europe/London", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "VAT Reg No", defaultTaxRate: 20 },
  { countryCode: "EU", countryName: "European Union (Eurozone)", currency: "EUR", symbol: "€", locale: "en-IE", timezone: "Europe/Berlin", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "EU VAT ID", defaultTaxRate: 19 },
  { countryCode: "AE", countryName: "United Arab Emirates", currency: "AED", symbol: "د.إ", locale: "en-AE", timezone: "Asia/Dubai", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "TRN", defaultTaxRate: 5 },
  { countryCode: "SA", countryName: "Saudi Arabia", currency: "SAR", symbol: "﷼", locale: "en-SA", timezone: "Asia/Riyadh", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "VAT No", defaultTaxRate: 15 },
  { countryCode: "QA", countryName: "Qatar", currency: "QAR", symbol: "ر.ق", locale: "en-QA", timezone: "Asia/Qatar", taxSystem: "Tax", taxLabel: "Tax", taxIdLabel: "Tax Card No", defaultTaxRate: 0 },
  { countryCode: "OM", countryName: "Oman", currency: "OMR", symbol: "ر.ع.", locale: "en-OM", timezone: "Asia/Muscat", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "VATIN", defaultTaxRate: 5 },
  { countryCode: "KW", countryName: "Kuwait", currency: "KWD", symbol: "د.ك", locale: "en-KW", timezone: "Asia/Kuwait", taxSystem: "Tax", taxLabel: "Tax", taxIdLabel: "Tax Reg No", defaultTaxRate: 0 },
  { countryCode: "BH", countryName: "Bahrain", currency: "BHD", symbol: ".د.ب", locale: "en-BH", timezone: "Asia/Bahrain", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "VAT Account No", defaultTaxRate: 10 },
  { countryCode: "SG", countryName: "Singapore", currency: "SGD", symbol: "S$", locale: "en-SG", timezone: "Asia/Singapore", taxSystem: "GST", taxLabel: "GST", taxIdLabel: "GST Reg No", defaultTaxRate: 9 },
  { countryCode: "AU", countryName: "Australia", currency: "AUD", symbol: "A$", locale: "en-AU", timezone: "Australia/Sydney", taxSystem: "GST", taxLabel: "GST", taxIdLabel: "ABN", defaultTaxRate: 10 },
  { countryCode: "NZ", countryName: "New Zealand", currency: "NZD", symbol: "NZ$", locale: "en-NZ", timezone: "Pacific/Auckland", taxSystem: "GST", taxLabel: "GST", taxIdLabel: "IRD / GST No", defaultTaxRate: 15 },
  { countryCode: "CA", countryName: "Canada", currency: "CAD", symbol: "C$", locale: "en-CA", timezone: "America/Toronto", taxSystem: "GST/HST", taxLabel: "HST", taxIdLabel: "Business No", defaultTaxRate: 13 },
  { countryCode: "CH", countryName: "Switzerland", currency: "CHF", symbol: "CHF", locale: "de-CH", timezone: "Europe/Zurich", taxSystem: "VAT", taxLabel: "MWST / VAT", taxIdLabel: "UID", defaultTaxRate: 8.1 },
  { countryCode: "JP", countryName: "Japan", currency: "JPY", symbol: "¥", locale: "ja-JP", timezone: "Asia/Tokyo", taxSystem: "Consumption Tax", taxLabel: "JCT", taxIdLabel: "Invoice Reg No", defaultTaxRate: 10 },
  { countryCode: "CN", countryName: "China", currency: "CNY", symbol: "¥", locale: "zh-CN", timezone: "Asia/Shanghai", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "USCC Tax ID", defaultTaxRate: 13 },
  { countryCode: "HK", countryName: "Hong Kong", currency: "HKD", symbol: "HK$", locale: "en-HK", timezone: "Asia/Hong_Kong", taxSystem: "Tax", taxLabel: "Tax", taxIdLabel: "BRN", defaultTaxRate: 0 },
  { countryCode: "KR", countryName: "South Korea", currency: "KRW", symbol: "₩", locale: "ko-KR", timezone: "Asia/Seoul", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "BRN", defaultTaxRate: 10 },
  { countryCode: "MY", countryName: "Malaysia", currency: "MYR", symbol: "RM", locale: "en-MY", timezone: "Asia/Kuala_Lumpur", taxSystem: "SST", taxLabel: "SST", taxIdLabel: "TIN / SST No", defaultTaxRate: 8 },
  { countryCode: "TH", countryName: "Thailand", currency: "THB", symbol: "฿", locale: "en-TH", timezone: "Asia/Bangkok", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "Tax ID", defaultTaxRate: 7 },
  { countryCode: "ID", countryName: "Indonesia", currency: "IDR", symbol: "Rp", locale: "id-ID", timezone: "Asia/Jakarta", taxSystem: "PPN", taxLabel: "PPN", taxIdLabel: "NPWP", defaultTaxRate: 11 },
  { countryCode: "PH", countryName: "Philippines", currency: "PHP", symbol: "₱", locale: "en-PH", timezone: "Asia/Manila", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "TIN", defaultTaxRate: 12 },
  { countryCode: "VN", countryName: "Vietnam", currency: "VND", symbol: "₫", locale: "vi-VN", timezone: "Asia/Ho_Chi_Minh", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "MST", defaultTaxRate: 10 },
  { countryCode: "ZA", countryName: "South Africa", currency: "ZAR", symbol: "R", locale: "en-ZA", timezone: "Africa/Johannesburg", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "VAT Reg No", defaultTaxRate: 15 },
  { countryCode: "NG", countryName: "Nigeria", currency: "NGN", symbol: "₦", locale: "en-NG", timezone: "Africa/Lagos", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "TIN", defaultTaxRate: 7.5 },
  { countryCode: "KE", countryName: "Kenya", currency: "KES", symbol: "KSh", locale: "en-KE", timezone: "Africa/Nairobi", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "KRA PIN", defaultTaxRate: 16 },
  { countryCode: "BR", countryName: "Brazil", currency: "BRL", symbol: "R$", locale: "pt-BR", timezone: "America/Sao_Paulo", taxSystem: "ISS/ICMS", taxLabel: "Tax", taxIdLabel: "CNPJ", defaultTaxRate: 17 },
  { countryCode: "MX", countryName: "Mexico", currency: "MXN", symbol: "MX$", locale: "es-MX", timezone: "America/Mexico_City", taxSystem: "IVA", taxLabel: "IVA", taxIdLabel: "RFC", defaultTaxRate: 16 },
  { countryCode: "TR", countryName: "Turkey", currency: "TRY", symbol: "₺", locale: "tr-TR", timezone: "Europe/Istanbul", taxSystem: "KDV", taxLabel: "KDV", taxIdLabel: "VKN", defaultTaxRate: 20 },
  { countryCode: "PL", countryName: "Poland", currency: "PLN", symbol: "zł", locale: "pl-PL", timezone: "Europe/Warsaw", taxSystem: "VAT", taxLabel: "VAT", taxIdLabel: "NIP", defaultTaxRate: 23 },
];

export function resolveCurrencySymbolForCode(currencyCode: string, locale = "en-US"): string {
  const code = (currencyCode || "INR").trim().toUpperCase();
  const preset = COUNTRY_CURRENCY_PRESETS.find((p) => p.currency === code);
  if (preset) return preset.symbol;
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    const cur = parts.find((p) => p.type === "currency")?.value;
    if (cur) return cur;
  } catch {
    // Fallback cleanly to code when unknown or non-ISO custom string
  }
  return code;
}

function getRuntimeTenantDefaults(): CurrencyTenantConfig {
  if (typeof window !== "undefined" && (window as any).__TURNKEY_TENANT_CFG__) {
    return (window as any).__TURNKEY_TENANT_CFG__;
  }
  return {};
}

export function setRuntimeTenantCurrencyConfig(cfg: CurrencyTenantConfig) {
  if (typeof window !== "undefined") {
    (window as any).__TURNKEY_TENANT_CFG__ = cfg;
  }
}

export function getTenantLocale(cfg?: CurrencyTenantConfig | null): string {
  const active = cfg || getRuntimeTenantDefaults();
  const currency = (active.currency || "INR").toUpperCase();
  return active.locale || (currency === "INR" ? "en-IN" : "en-US");
}

export function getCurrencySymbol(cfg?: CurrencyTenantConfig | null): string {
  const active = cfg || getRuntimeTenantDefaults();
  if (active.currencySymbol) return active.currencySymbol;
  const code = (active.currency || "INR").toUpperCase();
  return resolveCurrencySymbolForCode(code, active.locale || (code === "INR" ? "en-IN" : "en-US"));
}

export function formatMoney(
  val: number | string | null | undefined,
  cfg?: CurrencyTenantConfig | null,
  options?: { maximumFractionDigits?: number; minimumFractionDigits?: number; compact?: boolean },
): string {
  const active = cfg || getRuntimeTenantDefaults();
  const currency = (active.currency || "INR").toUpperCase();
  const locale = active.locale || (currency === "INR" ? "en-IN" : "en-US");
  const symbol = getCurrencySymbol(active);
  const numVal = Number(val ?? 0);
  if (!Number.isFinite(numVal)) return `${symbol}0`;

  if (options?.compact) {
    const abs = Math.abs(numVal);
    const sign = numVal < 0 ? "-" : "";
    if (currency === "INR") {
      if (abs >= 1e7) return `${sign}${symbol}${(abs / 1e7).toFixed(2)} Cr`;
      if (abs >= 1e5) return `${sign}${symbol}${(abs / 1e5).toFixed(2)} L`;
    } else {
      if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(2)}M`;
      if (abs >= 1e3) return `${sign}${symbol}${(abs / 1e3).toFixed(1)}K`;
    }
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: options?.maximumFractionDigits ?? 0,
      minimumFractionDigits: options?.minimumFractionDigits ?? 0,
    }).format(numVal);
  } catch {
    return `${symbol}${numVal.toLocaleString("en-US", {
      maximumFractionDigits: options?.maximumFractionDigits ?? 0,
    })}`;
  }
}

export function formatCurrencyExact(val: number | string | null | undefined, cfg?: CurrencyTenantConfig | null): string {
  return formatMoney(val, cfg, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
}
