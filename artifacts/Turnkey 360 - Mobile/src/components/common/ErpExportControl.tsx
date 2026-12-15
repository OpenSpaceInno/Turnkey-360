import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { downloadAuthenticated, parseJsonResponseSafely, authFetch } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Download, FileSpreadsheet, FileJson, FileCode2, ChevronDown, Settings2 } from "lucide-react";
import { ErpSyncConfigDialog } from "./ErpSyncConfigDialog";

interface ErpExportControlProps {
  entity: "invoices" | "bills" | "pos" | "vendor_bills" | "expenses" | "payments" | "all";
  label?: string;
  projectId?: number;
  className?: string;
}

export function ErpExportControl({
  entity,
  label = "Export to ERP",
  projectId,
  className,
}: ErpExportControlProps) {
  const { isModuleEnabled } = useTenantConfig();
  const [busy, setBusy] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);

  const { data: profiles = [] } = useQuery<any[]>({
    queryKey: ["erp_profiles"],
    queryFn: async () => {
      const res = await authFetch("/api/erp/profiles", { credentials: "include" });
      if (!res.ok) return [];
      const data = await parseJsonResponseSafely<any[]>(res);
      return Array.isArray(data) ? data : [];
    },
    enabled: isModuleEnabled("erp"),
    staleTime: 60_000,
  });

  if (!isModuleEnabled("erp")) return null;

  const triggerDownload = async (format: string, profileId?: number) => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ entity, format });
      if (projectId) params.set("projectId", String(projectId));
      if (profileId) params.set("profileId", String(profileId));
      const ext = format === "csv" ? "csv" : format === "json" ? "json" : "xml";
      await downloadAuthenticated(`/api/erp/export?${params.toString()}`, {
        filename: `ERP_${entity}_${Date.now()}.${ext}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const activeProfiles = profiles.filter((p) => p.isActive !== false);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          className={className || "gap-1.5 border-emerald-600/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950 font-semibold"}
        >
          <Download className="w-4 h-4" />
          <span>{busy ? "Exporting..." : label}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs flex items-center justify-between">
          <span>Generic ERP Formats</span>
          <Badge variant="outline" className="text-[10px] font-mono">Universal</Badge>
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => void triggerDownload("json")}>
          <FileJson className="w-4 h-4 mr-2 text-blue-600" />
          <span>Standard ERP JSON</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void triggerDownload("csv")}>
          <FileSpreadsheet className="w-4 h-4 mr-2 text-emerald-600" />
          <span>Universal Spreadsheet (CSV)</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void triggerDownload("xml")}>
          <FileCode2 className="w-4 h-4 mr-2 text-violet-600" />
          <span>Universal UBL / Generic XML</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void triggerDownload("tally_xml")}>
          <FileCode2 className="w-4 h-4 mr-2 text-amber-600" />
          <span>Tally Prime Adapter (XML)</span>
        </DropdownMenuItem>

        {activeProfiles.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs">Configured Profiles</DropdownMenuLabel>
            {activeProfiles.map((p: any) => (
              <DropdownMenuItem key={p.id} onClick={() => void triggerDownload(p.format || "json", p.id)}>
                <Download className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                <span className="truncate flex-1">{p.name}</span>
                <Badge variant="secondary" className="text-[9px] ml-2 uppercase">{p.format}</Badge>
              </DropdownMenuItem>
            ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setConfigOpen(true)}>
          <Settings2 className="w-3.5 h-3.5 mr-2 text-emerald-600" />
          <span>ERP Sync, Webhooks & Keys...</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
      <ErpSyncConfigDialog open={configOpen} onOpenChange={setConfigOpen} />
    </DropdownMenu>
  );
}
