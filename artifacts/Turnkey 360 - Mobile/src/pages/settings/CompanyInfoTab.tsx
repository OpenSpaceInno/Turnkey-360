import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { COUNTRY_CURRENCY_PRESETS, resolveCurrencySymbolForCode } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import {
  Building2,
  FileText,
  Landmark,
  MapPin,
  CheckCircle2,
  Globe,
  Phone,
  Mail,
  ShieldAlert,
  Image as ImageIcon,
} from "lucide-react";

export interface CompanySettingsData {
  id?: number;
  companyName: string;
  legalEntityType: string;
  gstin: string;
  pan: string;
  cin: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  currency: string;
  currencySymbol: string;
  locale?: string;
  timezone?: string;
  taxConfig?: {
    taxSystem?: string;
    taxLabel?: string;
    taxIdLabel?: string;
    defaultTaxRate?: number;
    retentionRate?: number;
    countryCode?: string;
  };
  logoUrl?: string;
  termsAndConditions: string;
}

const ENTITY_TYPES = [
  "Private Limited",
  "Public Limited",
  "Limited Liability Partnership (LLP)",
  "Partnership Firm",
  "Sole Proprietorship",
  "Joint Venture",
];

const MAJOR_BANKS = [
  "HDFC Bank Ltd.",
  "ICICI Bank Ltd.",
  "State Bank of India (SBI)",
  "Axis Bank Ltd.",
  "Kotak Mahindra Bank",
  "Bank of Baroda",
  "Punjab National Bank",
  "Other Bank",
];

export function CompanyInfoTab() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: company, isLoading } = useQuery<CompanySettingsData>({
    queryKey: ["/api/settings/company"],
    queryFn: async () => {
      const res = await fetch("/api/settings/company", { credentials: "include" });
      return parseJsonResponseSafely<CompanySettingsData>(res);
    },
  });

  const [form, setForm] = useState<CompanySettingsData>({
    companyName: "",
    legalEntityType: "Private Limited",
    gstin: "",
    pan: "",
    cin: "",
    email: "",
    phone: "",
    website: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    country: "",
    bankName: "",
    bankAccountName: "",
    bankAccountNumber: "",
    bankIfsc: "",
    bankBranch: "",
    currency: "INR",
    currencySymbol: "₹",
    locale: "en-IN",
    timezone: "Asia/Kolkata",
    taxConfig: {
      taxSystem: "GST",
      taxLabel: "GST",
      taxIdLabel: "GSTIN",
      defaultTaxRate: 18,
      retentionRate: 5,
      countryCode: "IN",
    },
    logoUrl: "",
    termsAndConditions:
      "1. All payments strictly payable within 30 days of invoice submission.\n2. Retention release upon Defect Liability Period (DLP) clearance.",
  });

  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (company) {
      setForm((prev) => ({
        ...prev,
        ...company,
      }));
    }
  }, [company]);

  const handleChange = (field: keyof CompanySettingsData, value: string) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await fetch("/api/settings/company", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });

      const data = await parseJsonResponseSafely<CompanySettingsData>(res);

      toast({
        title: "Company Settings Saved",
        description: "Corporate profile, regional currency, tax settings, and bank details updated.",
      });

      queryClient.setQueryData(["/api/settings/company"], data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workspace_config"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] }),
      ]);
    } catch (err: any) {
      toast({
        title: "Save Failed",
        description: formatFriendlyErrorMessage(err),
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <div className="p-8 text-center text-muted-foreground">Loading company profile...</div>;
  }

  return (
    <form onSubmit={handleSaveCompany} className="space-y-6">
      {/* 1. Corporate Identity */}
      <Card className="shadow-sm border">
        <CardHeader>
          <CardTitle className="text-xl flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Corporate Identity & Legal Entity
          </CardTitle>
          <CardDescription>
            Official company naming, corporate identification number, and branding assets
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="company-name">Company Legal Name *</Label>
              <Input
                id="company-name"
                value={form.companyName}
                onChange={(e) => handleChange("companyName", e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="entity-type">Legal Entity Type</Label>
              <Select
                value={form.legalEntityType}
                onValueChange={(val) => handleChange("legalEntityType", val)}
              >
                <SelectTrigger id="entity-type">
                  <SelectValue placeholder="Select Entity Type" />
                </SelectTrigger>
                <SelectContent>
                  {ENTITY_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cin-number">CIN (Corporate ID Number)</Label>
              <Input
                id="cin-number"
                value={form.cin}
                onChange={(e) => handleChange("cin", e.target.value.toUpperCase())}
                placeholder="U45200MH2021PTC123456"
                className="font-mono text-sm uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="official-website">Official Website</Label>
              <div className="relative">
                <Input
                  id="official-website"
                  value={form.website}
                  onChange={(e) => handleChange("website", e.target.value)}
                  placeholder="https://turnkey360.in"
                  className="pl-8"
                />
                <Globe className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="logo-url">Company Logo URL</Label>
              <div className="relative">
                <Input
                  id="logo-url"
                  value={form.logoUrl || ""}
                  onChange={(e) => handleChange("logoUrl", e.target.value)}
                  placeholder="https://..."
                  className="pl-8"
                />
                <ImageIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              </div>
            </div>
          </div>

          {form.logoUrl && (
            <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-md border text-xs">
              <ResolvedImage
                src={form.logoUrl}
                alt="Company Logo Preview"
                className="h-10 w-10 object-cover rounded-md border"
              />
              <span className="text-muted-foreground">
                Logo preview will appear on exported RA Bills, Work Orders, and Client Tax Invoices.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Tax & Compliance Details */}
      <Card className="shadow-sm border">
        <CardHeader>
          <CardTitle className="text-xl flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-primary" />
            Country Currency, Tax &amp; Statutory Settings
          </CardTitle>
          <CardDescription>
            Configure any country currency, locale, tax registration label, and default tax rate for invoices and ERP export
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="country-preset">Country / Region Currency Preset</Label>
              <select
                id="country-preset"
                value={
                  COUNTRY_CURRENCY_PRESETS.find((p) => p.currency === form.currency && p.locale === form.locale)?.countryCode ||
                  COUNTRY_CURRENCY_PRESETS.find((p) => p.currency === form.currency)?.countryCode ||
                  "CUSTOM"
                }
                onChange={(e) => {
                  const preset = COUNTRY_CURRENCY_PRESETS.find((p) => p.countryCode === e.target.value);
                  if (!preset) return;
                  setForm((prev) => ({
                    ...prev,
                    country: preset.countryName,
                    currency: preset.currency,
                    currencySymbol: preset.symbol,
                    locale: preset.locale,
                    timezone: preset.timezone,
                    taxConfig: {
                      ...(prev.taxConfig || {}),
                      taxSystem: preset.taxSystem,
                      taxLabel: preset.taxLabel,
                      taxIdLabel: preset.taxIdLabel,
                      defaultTaxRate: preset.defaultTaxRate,
                      countryCode: preset.countryCode,
                    },
                  }));
                }}
                className="w-full h-10 px-3 rounded-md border bg-background text-sm"
              >
                {COUNTRY_CURRENCY_PRESETS.map((p) => (
                  <option key={p.countryCode} value={p.countryCode}>
                    {p.countryName} — {p.currency} ({p.symbol})
                  </option>
                ))}
                <option value="CUSTOM">Custom Country / Manual ISO Code</option>
              </select>
              <p className="text-[11px] text-muted-foreground">Auto-fills currency, locale &amp; tax defaults; edit freely below</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="currency">Currency Code (ISO-4217) &amp; Symbol</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id="currency"
                  value={form.currency}
                  onChange={(e) => {
                    const code = e.target.value.toUpperCase();
                    setForm((prev) => ({
                      ...prev,
                      currency: code,
                      ...(code.length === 3 ? { currencySymbol: resolveCurrencySymbolForCode(code, prev.locale || "en-US") } : {}),
                    }));
                  }}
                  placeholder="USD"
                  maxLength={6}
                  className="font-mono text-sm uppercase"
                />
                <Input
                  id="currency-sym"
                  value={form.currencySymbol}
                  onChange={(e) => handleChange("currencySymbol", e.target.value)}
                  placeholder="$"
                  maxLength={8}
                  className="text-center font-bold"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">Supports any ISO-4217 code (INR, USD, EUR, JPY, CAD, AED, etc.)</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="locale">Number Locale &amp; Default Tax %</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id="locale"
                  value={form.locale || "en-US"}
                  onChange={(e) => setForm((prev) => ({ ...prev, locale: e.target.value }))}
                  placeholder="en-US"
                  className="font-mono text-xs"
                />
                <Input
                  id="default-tax-rate"
                  type="number"
                  step="0.5"
                  value={form.taxConfig?.defaultTaxRate ?? 18}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      taxConfig: { ...(prev.taxConfig || {}), defaultTaxRate: Number(e.target.value) || 0 },
                    }))
                  }
                  placeholder="18"
                  className="font-mono text-xs"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">Used for formatting &amp; default invoice tax</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="gstin">{form.taxConfig?.taxIdLabel || "Tax Registration ID"}</Label>
              <Input
                id="gstin"
                value={form.gstin}
                onChange={(e) => handleChange("gstin", e.target.value.toUpperCase())}
                placeholder="Tax / VAT / GST / EIN Number"
                className="font-mono text-sm uppercase font-semibold"
                maxLength={32}
              />
              <p className="text-[11px] text-muted-foreground">Primary tax / VAT registration identifier printed on invoices</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pan">Secondary / Corporate Tax ID</Label>
              <Input
                id="pan"
                value={form.pan}
                onChange={(e) => handleChange("pan", e.target.value.toUpperCase())}
                placeholder="PAN / TIN / Secondary Tax ID"
                className="font-mono text-sm uppercase font-semibold"
                maxLength={24}
              />
              <p className="text-[11px] text-muted-foreground">Used for withholding tax / statutory certificates</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tax-label">Tax Label &amp; Timezone</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id="tax-label"
                  value={form.taxConfig?.taxLabel || "Tax"}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      taxConfig: { ...(prev.taxConfig || {}), taxLabel: e.target.value, taxSystem: e.target.value },
                    }))
                  }
                  placeholder="VAT / GST"
                  className="text-xs"
                />
                <Input
                  id="timezone"
                  value={form.timezone || "UTC"}
                  onChange={(e) => setForm((prev) => ({ ...prev, timezone: e.target.value }))}
                  placeholder="Asia/Kolkata"
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Corporate Office Address & Contact */}
      <Card className="shadow-sm border">
        <CardHeader>
          <CardTitle className="text-xl flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" />
            Corporate Office & Contact Info
          </CardTitle>
          <CardDescription>
            Registered head office coordinates printed on contractual correspondence
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="address">Office Street / Building Address *</Label>
            <Input
              id="address"
              value={form.address}
              onChange={(e) => handleChange("address", e.target.value)}
              placeholder="Building, Floor, Business Park, Road"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="city">City *</Label>
              <Input
                id="city"
                value={form.city}
                onChange={(e) => handleChange("city", e.target.value)}
                placeholder="e.g. Mumbai"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="state">State *</Label>
              <Input
                id="state"
                value={form.state}
                onChange={(e) => handleChange("state", e.target.value)}
                placeholder="e.g. Maharashtra"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pincode">Postal PIN Code *</Label>
              <Input
                id="pincode"
                value={form.pincode}
                onChange={(e) => handleChange("pincode", e.target.value)}
                placeholder="e.g. 400076"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="country">Country</Label>
              <Input
                id="country"
                value={form.country}
                onChange={(e) => handleChange("country", e.target.value)}
                placeholder="India"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="phone">Official Telephone / Helpdesk</Label>
              <div className="relative">
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => handleChange("phone", e.target.value)}
                  placeholder="+91 22 6789 4321"
                  className="pl-8"
                />
                <Phone className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="billing-email">Billing / Accounts Email *</Label>
              <div className="relative">
                <Input
                  id="billing-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => handleChange("email", e.target.value)}
                  placeholder="billing@turnkey360.in"
                  className="pl-8"
                  required
                />
                <Mail className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4. Invoice Banking Details (Printed on RA Bills & Invoices) */}
      <Card className="shadow-sm border">
        <CardHeader>
          <CardTitle className="text-xl flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" />
            Bank Account Details (Client Invoicing & RA Bills)
          </CardTitle>
          <CardDescription>
            Direct NEFT/RTGS banking particulars embedded on client invoices for payment settlement
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="bank-name">Bank Name *</Label>
              <Input
                id="bank-name"
                value={form.bankName}
                onChange={(e) => handleChange("bankName", e.target.value)}
                placeholder="e.g. Primary Corporate Bank"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account-name">Beneficiary / Account Name *</Label>
              <Input
                id="account-name"
                value={form.bankAccountName}
                onChange={(e) => handleChange("bankAccountName", e.target.value)}
                placeholder="Turnkey 360° Solutions Private Limited"
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="account-num">Bank Account Number *</Label>
              <Input
                id="account-num"
                value={form.bankAccountNumber}
                onChange={(e) => handleChange("bankAccountNumber", e.target.value)}
                placeholder="50200055443322"
                className="font-mono font-semibold"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ifsc-code">Bank Routing / IFSC / SWIFT Code *</Label>
              <Input
                id="ifsc-code"
                value={form.bankIfsc}
                onChange={(e) => handleChange("bankIfsc", e.target.value.toUpperCase())}
                placeholder="e.g. Routing / IFSC / SWIFT"
                className="font-mono uppercase font-semibold"
                maxLength={11}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch-name">Branch Location</Label>
              <Input
                id="branch-name"
                value={form.bankBranch}
                onChange={(e) => handleChange("bankBranch", e.target.value)}
                placeholder="e.g. Powai Branch, Mumbai"
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-2">
            <Label htmlFor="terms-cond">Default Terms & Conditions (Client Invoices)</Label>
            <Textarea
              id="terms-cond"
              value={form.termsAndConditions}
              onChange={(e) => handleChange("termsAndConditions", e.target.value)}
              rows={3}
              placeholder="Standard payment terms, retention timelines, and interest clauses..."
            />
          </div>
        </CardContent>

        <CardFooter className="border-t bg-muted/10 py-4 flex items-center justify-between">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>Bank details and terms automatically sync with the Client Billing (AR) module.</span>
          </div>
          <Button type="submit" disabled={isSaving} className="gap-2 shrink-0">
            {isSaving ? "Saving Configuration..." : "Save Company Configuration"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

