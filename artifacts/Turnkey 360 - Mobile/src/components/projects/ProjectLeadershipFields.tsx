import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { authFetch } from "@/lib/authFetch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface LeadershipUserOption {
  id: number;
  name: string;
  activeRole?: string | null;
  roles?: string[] | null;
  designation?: string | null;
}

interface RoleItem {
  id: number;
  key: string;
  name: string;
}

export const BUILTIN_LEADERSHIP_SLOTS: Array<{
  roleKey: string;
  field: string;
  label: string;
}> = [
  { roleKey: "project_manager", field: "projectManagerId", label: "Project Manager (PM)" },
  { roleKey: "engineer", field: "siteEngineerId", label: "Site Engineer" },
  { roleKey: "supervisor", field: "siteSupervisorId", label: "Site Supervisor / Foreman" },
  { roleKey: "qa_engineer", field: "qaEngineerId", label: "QA / QC Engineer" },
  { roleKey: "storekeeper", field: "storekeeperId", label: "Site Storekeeper" },
  { roleKey: "subcontractor", field: "subcontractorId", label: "Subcontractor Lead" },
  { roleKey: "accountant", field: "accountantId", label: "Accountant / Finance" },
  { roleKey: "procurement_officer", field: "procurementOfficerId", label: "Procurement Officer" },
  { roleKey: "sales_manager", field: "salesManagerId", label: "Sales / BD Manager" },
  { roleKey: "viewer", field: "clientPmcId", label: "Client / PMC Viewer" },
];

const ROLE_KEY_TO_FIELD = new Map(
  BUILTIN_LEADERSHIP_SLOTS.map((s) => [s.roleKey, s.field])
);

export interface LeadershipState {
  fields: Record<string, string>;
  custom: Record<string, string>;
}

export function initLeadershipState(project?: any): LeadershipState {
  const fields: Record<string, string> = {};
  for (const slot of BUILTIN_LEADERSHIP_SLOTS) {
    const val = project?.[slot.field];
    fields[slot.field] = val ? String(val) : "none";
  }

  const custom: Record<string, string> = {};
  const rawCustom = project?.leadershipAssignments;
  if (rawCustom && typeof rawCustom === "object") {
    for (const [k, v] of Object.entries(rawCustom)) {
      if (v) custom[k] = String(v);
    }
  }
  return { fields, custom };
}

const toId = (v?: string): number | null =>
  v && v !== "none" ? Number(v) : null;

export function toLeadershipPayload(state: LeadershipState) {
  const leadershipAssignments: Record<string, number> = {};
  for (const [k, v] of Object.entries(state.custom)) {
    const id = toId(v);
    if (id) leadershipAssignments[k] = id;
  }

  return {
    projectManagerId: toId(state.fields.projectManagerId),
    siteEngineerId: toId(state.fields.siteEngineerId),
    siteSupervisorId: toId(state.fields.siteSupervisorId),
    qaEngineerId: toId(state.fields.qaEngineerId),
    storekeeperId: toId(state.fields.storekeeperId),
    subcontractorId: toId(state.fields.subcontractorId),
    accountantId: toId(state.fields.accountantId),
    procurementOfficerId: toId(state.fields.procurementOfficerId),
    salesManagerId: toId(state.fields.salesManagerId),
    clientPmcId: toId(state.fields.clientPmcId),
    leadershipAssignments,
  };
}

export function ProjectLeadershipFields({
  value,
  onChange,
  usersList,
}: {
  value: LeadershipState;
  onChange: (next: LeadershipState) => void;
  usersList?: LeadershipUserOption[];
}) {
  const { data: roles = [] } = useQuery<RoleItem[]>({
    queryKey: ["/api/roles"],
    queryFn: async () => {
      const res = await authFetch("/api/roles");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const allSlots = useMemo(() => {
    const slots = [...BUILTIN_LEADERSHIP_SLOTS.map((s) => ({ ...s, isCustom: false }))];
    for (const r of roles) {
      if (r.key === "admin") continue;
      if (!ROLE_KEY_TO_FIELD.has(r.key)) {
        slots.push({
          roleKey: r.key,
          field: r.key,
          label: r.name,
          isCustom: true,
        });
      }
    }
    return slots;
  }, [roles]);

  const handleSelect = (slot: { roleKey: string; field: string; isCustom: boolean }, val: string) => {
    if (slot.isCustom) {
      onChange({
        ...value,
        custom: { ...value.custom, [slot.roleKey]: val },
      });
    } else {
      onChange({
        ...value,
        fields: { ...value.fields, [slot.field]: val },
      });
    }
  };

  return (
    <div className="sm:col-span-2 col-span-2 p-3 bg-muted/40 rounded-lg border space-y-3">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
        Assigned Project Leadership Team
      </span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {allSlots.map((slot) => {
          const currentVal = slot.isCustom
            ? value.custom[slot.roleKey] || "none"
            : value.fields[slot.field] || "none";
          return (
            <div key={slot.roleKey} className="space-y-1">
              <Label className="text-xs">{slot.label}</Label>
              <Select
                value={currentVal}
                onValueChange={(v) => handleSelect(slot, v)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder={`Select ${slot.label}`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" className="text-xs text-muted-foreground">
                    -- Unassigned --
                  </SelectItem>
                  {(() => {
                    const sorted = [...(usersList || [])].sort((a, b) => {
                      const aMatch =
                        a.activeRole === slot.roleKey ||
                        (Array.isArray(a.roles) && a.roles.includes(slot.roleKey));
                      const bMatch =
                        b.activeRole === slot.roleKey ||
                        (Array.isArray(b.roles) && b.roles.includes(slot.roleKey));
                      if (aMatch !== bMatch) return aMatch ? -1 : 1;
                      return a.name.localeCompare(b.name);
                    });
                    return sorted.map((u) => {
                      const roleDisplay = String(u.activeRole || "user").replace(/_/g, " ");
                      return (
                        <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                          {u.name} · {roleDisplay}
                          {u.designation ? ` (${u.designation})` : ""}
                        </SelectItem>
                      );
                    });
                  })()}
                </SelectContent>
              </Select>
            </div>
          );
        })}
      </div>
    </div>
  );
}
