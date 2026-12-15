import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authFetch, parseJsonResponseSafely } from "@/lib/authFetch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Copy, Key, Plus, Trash2, Webhook, Settings2, CheckCircle2 } from "lucide-react";

const WEBHOOK_EVENTS = [
  { id: "invoice.issued", label: "Invoice Issued" },
  { id: "bill.approved", label: "RA Bill Approved" },
  { id: "po.issued", label: "Purchase Order Issued" },
  { id: "payment.recorded", label: "Payment / Receipt Recorded" },
  { id: "vendor_bill.matched", label: "Vendor Bill 3-Way Matched" },
];

export function ErpSyncConfigDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: profiles = [], refetch: refetchProfiles } = useQuery<any[]>({
    queryKey: ["erp_profiles"],
    queryFn: async () => {
      const res = await authFetch("/api/erp/profiles");
      if (!res.ok) return [];
      return (await parseJsonResponseSafely<any[]>(res)) || [];
    },
    enabled: open,
  });

  const { data: webhooks = [], refetch: refetchWebhooks } = useQuery<any[]>({
    queryKey: ["erp_webhooks"],
    queryFn: async () => {
      const res = await authFetch("/api/erp/webhooks");
      if (!res.ok) return [];
      return (await parseJsonResponseSafely<any[]>(res)) || [];
    },
    enabled: open,
  });

  const { data: apiKeys = [], refetch: refetchKeys } = useQuery<any[]>({
    queryKey: ["erp_api_keys"],
    queryFn: async () => {
      const res = await authFetch("/api/erp/api-keys");
      if (!res.ok) return [];
      return (await parseJsonResponseSafely<any[]>(res)) || [];
    },
    enabled: open,
  });

  const defaultProfile = profiles.find((p) => p.isDefault) || profiles[0];
  const [coaDraft, setCoaDraft] = useState<Record<string, string> | null>(null);
  const currentCoa = coaDraft || (defaultProfile?.ledgerMappingJson || {});
  const [savingCoa, setSavingCoa] = useState(false);

  const [hookName, setHookName] = useState("");
  const [hookUrl, setHookUrl] = useState("");
  const [hookEvents, setHookEvents] = useState<string[]>(WEBHOOK_EVENTS.map((e) => e.id));
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [creatingHook, setCreatingHook] = useState(false);

  const [keyName, setKeyName] = useState("");
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);
  const [creatingKey, setCreatingKey] = useState(false);

  const saveCoaMapping = async () => {
    if (!defaultProfile) return;
    setSavingCoa(true);
    try {
      const res = await authFetch(`/api/erp/profiles/${defaultProfile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ledgerMappingJson: currentCoa }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Save failed");
      await refetchProfiles();
      queryClient.invalidateQueries({ queryKey: ["erp_profiles"] });
      setCoaDraft(null);
      toast({ title: "Chart of Accounts Saved", description: "Generic ERP ledger codes updated." });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSavingCoa(false);
    }
  };

  const createWebhook = async () => {
    if (!hookName.trim() || !hookUrl.trim()) return;
    setCreatingHook(true);
    try {
      const res = await authFetch("/api/erp/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: hookName.trim(), targetUrl: hookUrl.trim(), events: hookEvents }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to add webhook");
      setRevealedSecret(data.signingSecret || null);
      setHookName("");
      setHookUrl("");
      await refetchWebhooks();
      toast({ title: "Webhook Created", description: "Copy the HMAC signing secret shown below." });
    } catch (err: any) {
      toast({ title: "Webhook Error", description: err.message, variant: "destructive" });
    } finally {
      setCreatingHook(false);
    }
  };

  const deleteWebhook = async (id: number) => {
    await authFetch(`/api/erp/webhooks/${id}`, { method: "DELETE" });
    await refetchWebhooks();
  };

  const createApiKey = async () => {
    if (!keyName.trim()) return;
    setCreatingKey(true);
    try {
      const res = await authFetch("/api/erp/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: keyName.trim(), scopes: ["erp:read", "erp:ack"] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to issue API key");
      setRevealedApiKey(data.apiKey || null);
      setKeyName("");
      await refetchKeys();
      toast({ title: "ERP API Key Generated", description: "Store this key safely; it is shown only once." });
    } catch (err: any) {
      toast({ title: "Key Error", description: err.message, variant: "destructive" });
    } finally {
      setCreatingKey(false);
    }
  };

  const deleteApiKey = async (id: number) => {
    await authFetch(`/api/erp/api-keys/${id}`, { method: "DELETE" });
    await refetchKeys();
  };

  const copyText = (val: string) => {
    navigator.clipboard?.writeText(val);
    toast({ title: "Copied to clipboard" });
  };

  const coaFields: Array<[string, string, string]> = [
    ["revenueAccount", "Revenue Account Code", "4000-REVENUE"],
    ["salesRevenueLedger", "Sales Ledger Name", "Project & Service Revenue"],
    ["receivableAccount", "Accounts Receivable Code", "1200-AR"],
    ["payableAccount", "Accounts Payable Code", "2000-AP"],
    ["cogsExpenseAccount", "Direct COGS / Material Code", "5000-COGS"],
    ["taxOutputAccount", "Output Tax Liability Code", "2200-TAX-OUT"],
    ["taxInputAccount", "Input Tax Credit Code", "1300-TAX-IN"],
    ["retentionAccount", "Retention Receivable Code", "1250-RETENTION"],
    ["defaultCostCenter", "Default Cost Center", "SITE-OPS"],
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-emerald-600" />
            ERP & Accounting Sync Configuration
          </DialogTitle>
          <DialogDescription>
            Configure double-entry Chart of Accounts mappings, HMAC-SHA256 webhooks, and scoped pull API keys for any external ERP.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="coa" className="mt-2">
          <TabsList className="grid grid-cols-3 w-full">
            <TabsTrigger value="coa">Chart of Accounts</TabsTrigger>
            <TabsTrigger value="webhooks">Webhooks ({webhooks.length})</TabsTrigger>
            <TabsTrigger value="keys">API Keys ({apiKeys.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="coa" className="space-y-4 pt-3">
            {defaultProfile ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {coaFields.map(([field, label, placeholder]) => (
                    <div key={field} className="space-y-1">
                      <Label className="text-xs">{label}</Label>
                      <Input
                        value={currentCoa[field] ?? ""}
                        placeholder={placeholder}
                        onChange={(e) =>
                          setCoaDraft({
                            ...currentCoa,
                            [field]: e.target.value,
                          })
                        }
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" onClick={saveCoaMapping} disabled={savingCoa}>
                    <CheckCircle2 className="w-4 h-4 mr-1.5" />
                    {savingCoa ? "Saving..." : "Save Chart of Accounts"}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground py-4">No active ERP profile found for this workspace.</p>
            )}
          </TabsContent>

          <TabsContent value="webhooks" className="space-y-4 pt-3">
            {revealedSecret && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-3 space-y-1.5">
                <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  HMAC-SHA256 Signing Secret (shown once):
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono break-all flex-1">{revealedSecret}</code>
                  <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => copyText(revealedSecret)}>
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}

            <div className="rounded-lg border p-3 space-y-3 bg-muted/20">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs">Connector Name</Label>
                  <Input
                    placeholder="e.g. Zoho Books / SAP Webhook"
                    value={hookName}
                    onChange={(e) => setHookName(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">HTTPS Endpoint URL</Label>
                  <Input
                    placeholder="https://erp.company.com/webhooks/turnkey"
                    value={hookUrl}
                    onChange={(e) => setHookUrl(e.target.value)}
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                {WEBHOOK_EVENTS.map((ev) => (
                  <label key={ev.id} className="flex items-center gap-1.5 text-xs cursor-pointer">
                    <Checkbox
                      checked={hookEvents.includes(ev.id)}
                      onCheckedChange={(chk) =>
                        setHookEvents((prev) =>
                          chk ? Array.from(new Set([...prev, ev.id])) : prev.filter((x) => x !== ev.id),
                        )
                      }
                    />
                    <span>{ev.label}</span>
                  </label>
                ))}
              </div>
              <Button size="sm" onClick={createWebhook} disabled={creatingHook}>
                <Plus className="w-4 h-4 mr-1" />
                {creatingHook ? "Adding..." : "Register Webhook"}
              </Button>
            </div>

            <div className="space-y-2">
              {webhooks.map((w: any) => (
                <div key={w.id} className="flex items-center justify-between border rounded-lg p-2.5 text-xs">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-semibold flex items-center gap-2">
                      <Webhook className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{w.name}</span>
                      {w.lastStatusCode ? (
                        <Badge variant="outline" className="text-[10px]">HTTP {w.lastStatusCode}</Badge>
                      ) : null}
                    </div>
                    <div className="text-muted-foreground font-mono truncate">{w.targetUrl}</div>
                  </div>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => deleteWebhook(w.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="keys" className="space-y-4 pt-3">
            {revealedApiKey && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-1.5">
                <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  X-ERP-API-Key (copy now, shown once):
                </div>
                <div className="flex items-center gap-2">
                  <code className="text-xs font-mono break-all flex-1">{revealedApiKey}</code>
                  <Button size="icon" variant="outline" className="h-7 w-7" onClick={() => copyText(revealedApiKey)}>
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}

            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1">
                <Label className="text-xs">Integration Key Label</Label>
                <Input
                  placeholder="e.g. QuickBooks Middleware Pull Key"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <Button size="sm" onClick={createApiKey} disabled={creatingKey}>
                <Key className="w-4 h-4 mr-1.5" />
                {creatingKey ? "Generating..." : "Issue API Key"}
              </Button>
            </div>

            <div className="space-y-2">
              {apiKeys.map((k: any) => (
                <div key={k.id} className="flex items-center justify-between border rounded-lg p-2.5 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-semibold flex items-center gap-2">
                      <Key className="w-3.5 h-3.5 text-amber-600" />
                      <span>{k.name}</span>
                      <code className="text-[10px] bg-muted px-1.5 py-0.5 rounded">{k.keyPrefix}</code>
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      Scopes: {(k.scopes || []).join(", ")}
                    </div>
                  </div>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => deleteApiKey(k.id)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
