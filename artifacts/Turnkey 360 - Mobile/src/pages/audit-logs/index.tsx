import { useState, useMemo } from "react";
import { useListAuditLogs } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { Download } from "lucide-react";

export default function AuditLogs() {
  const { data: logs, isLoading, isError, refetch } = useListAuditLogs();

  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [activityFilter, setActivityFilter] = useState("");

  const uniqueActivities = useMemo(() => {
    if (!logs) return [];
    return Array.from(new Set(logs.map((l) => l.activity).filter(Boolean)));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (!logs) return [];
    return logs.filter((log) => {
      const searchLower = search.toLowerCase();
      if (search && !log.activity?.toLowerCase().includes(searchLower) && !log.resourceType?.toLowerCase().includes(searchLower)) {
        return false;
      }
      if (activityFilter && log.activity !== activityFilter) return false;
      if (dateFrom) {
        const logDate = new Date(log.createdAt);
        if (logDate < new Date(dateFrom)) return false;
      }
      if (dateTo) {
        const logDate = new Date(log.createdAt);
        const toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
        if (logDate > toDate) return false;
      }
      return true;
    });
  }, [logs, search, dateFrom, dateTo, activityFilter]);

  const escapeCsvCell = (raw: unknown) => {
    let s = String(raw ?? "");
    if (/^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    return `"${s.replace(/"/g, '""')}"`;
  };

  const exportCsv = () => {
    const header = "Timestamp,User,Activity,Resource,Status\n";
    const rows = filteredLogs
      .map((l) =>
        [l.createdAt, l.userId, l.activity, l.resourceType, (l as any).status ?? ""]
          .map(escapeCsvCell)
          .join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "audit-logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="space-y-3 p-6">
        <div className="h-8 w-48 rounded bg-muted animate-pulse" />
        <div className="h-64 rounded-lg bg-muted/60 animate-pulse" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6 text-center space-y-2 border rounded-lg bg-destructive/5 border-destructive/30">
        <p className="text-sm font-medium text-destructive">Failed to load audit logs.</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Audit Logs</h1>
          <p className="text-muted-foreground">System-wide activity and security logs.</p>
        </div>
        <Button variant="outline" size="sm" className="gap-2 shrink-0" onClick={exportCsv}>
          <Download className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3 p-4 border rounded-lg bg-muted/30">
        <Input
          placeholder="Search activity or resource..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs bg-background"
        />
        <Input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="w-40 bg-background"
          title="From date"
        />
        <Input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="w-40 bg-background"
          title="To date"
        />
        <select
          value={activityFilter}
          onChange={(e) => setActivityFilter(e.target.value)}
          className="border rounded-md px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">All Activities</option>
          {uniqueActivities.map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>
        {(search || dateFrom || dateTo || activityFilter) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); setActivityFilter(""); }}
          >
            Clear filters
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground self-center">
          {filteredLogs.length} of {logs?.length ?? 0} records
        </span>
      </div>

      <div className="rounded-md border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-muted-foreground border-b">
              <tr>
                <th className="px-4 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Activity</th>
                <th className="px-4 py-3 font-medium">Resource</th>
                <th className="px-4 py-3 font-medium">Resource ID</th>
                <th className="px-4 py-3 font-medium">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y font-mono text-xs">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-accent/50 transition-colors">
                  <td className="px-4 py-2">{format(new Date(log.createdAt), "yyyy-MM-dd HH:mm:ss")}</td>
                  <td className="px-4 py-2 font-sans">{log.userName || log.userId}</td>
                  <td className="px-4 py-2 text-primary">{log.activity}</td>
                  <td className="px-4 py-2">{log.resourceType}</td>
                  <td className="px-4 py-2">{log.resourceId ?? "-"}</td>
                  <td className="px-4 py-2 text-muted-foreground">{log.ipAddress || "-"}</td>
                </tr>
              ))}
              {!filteredLogs.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground font-sans text-sm">
                    No audit logs found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
