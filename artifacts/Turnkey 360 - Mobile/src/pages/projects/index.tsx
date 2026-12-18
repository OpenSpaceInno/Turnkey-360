import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useListProjects, useGetCurrentUser } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Plus, Search, MapPin, Calendar, ArrowRight, Building2, Banknote, Users, Briefcase, Filter, Shield, AlertCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { formatFriendlyErrorMessage } from "@/lib/authFetch";
import { PortfolioFinancialComparisonCard, type ProjectFinancialSnapshot } from "@/components/projects/ProjectReviewPanels";
import { format } from "date-fns";
import { NewProjectDialog } from "@/components/dialogs/create-dialogs";
import { formatMoney } from "@/lib/currency";
import { canViewCommercials, ROLE_CONFIG } from "@/lib/role-navigation";

const STATUS_STYLE: Record<string, { badge: "default" | "secondary" | "outline" | "destructive"; bar: string }> = {
  planning:    { badge: "outline",     bar: "bg-amber-400" },
  procurement: { badge: "secondary",   bar: "bg-blue-500" },
  execution:   { badge: "secondary",   bar: "bg-indigo-500" },
  qc:          { badge: "secondary",   bar: "bg-purple-500" },
  handover:    { badge: "default",     bar: "bg-emerald-500" },
  archived:    { badge: "outline",     bar: "bg-muted-foreground" },
  in_progress: { badge: "secondary",   bar: "bg-primary" },
  on_hold:     { badge: "destructive", bar: "bg-destructive" },
  completed:   { badge: "default",     bar: "bg-emerald-600" },
};

export default function Projects() {
  const [, navigate] = useLocation();
  const { data: user } = useGetCurrentUser();
  const { data: projects, isLoading, isError, error, refetch } = useListProjects();
  const [search, setSearch] = useState("");
  const [filterAssignedOnly, setFilterAssignedOnly] = useState(false);

  const role = user?.activeRole || "viewer";
  const isRestrictedRole = !["admin", "accountant", "sales_manager"].includes(role);
  const canSeeBudget = canViewCommercials(role);
  const canCreate = ["admin", "project_manager", "sales_manager"].includes(role);

  const filtered = projects?.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.clientName && p.clientName.toLowerCase().includes(search.toLowerCase()));
    if (!matchesSearch) return false;
    if (!filterAssignedOnly) return true;
    const pAny = p as any;
    const uid = user?.id ? Number(user.id) : null;
    if (!uid) return false;
    const matchesUid = (idVal: any) => idVal != null && Number(idVal) === uid;
    return (
      pAny.isAssigned === true ||
      matchesUid(pAny.projectManagerId) ||
      matchesUid(pAny.projectManager?.id) ||
      matchesUid(pAny.siteEngineerId) ||
      matchesUid(pAny.siteEngineer?.id) ||
      matchesUid(pAny.siteSupervisorId) ||
      matchesUid(pAny.siteSupervisor?.id) ||
      matchesUid(pAny.qaEngineerId) ||
      matchesUid(pAny.qaEngineer?.id) ||
      matchesUid(pAny.storekeeperId) ||
      matchesUid(pAny.storekeeper?.id) ||
      matchesUid(pAny.subcontractorId) ||
      matchesUid(pAny.subcontractor?.id) ||
      matchesUid(pAny.accountantId) ||
      matchesUid(pAny.accountant?.id) ||
      matchesUid(pAny.procurementOfficerId) ||
      matchesUid(pAny.procurementOfficer?.id) ||
      matchesUid(pAny.salesManagerId) ||
      matchesUid(pAny.salesManager?.id) ||
      matchesUid(pAny.clientPmcId) ||
      matchesUid(pAny.clientPmc?.id) ||
      matchesUid(pAny.createdById)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Projects</h1>
          <p className="text-muted-foreground">Manage active construction and turnkey EPC projects.</p>
        </div>
        {canCreate && (
          <NewProjectDialog
            trigger={
              <Button className="shrink-0 gap-2">
                <Plus className="h-4 w-4" /> New Project
              </Button>
            }
            onCreated={id => navigate(`/projects/${id}`)}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search projects..."
            className="pl-8"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          {isRestrictedRole ? (
            <Badge
              variant="outline"
              className="text-xs py-1 px-2.5 bg-emerald-50 text-emerald-700 border-emerald-300 flex items-center gap-1.5 font-medium shadow-xs"
            >
              <Shield className="h-3.5 w-3.5 text-emerald-600" />
              Role-Scoped: Assigned Projects Only ({ROLE_CONFIG[role]?.shortLabel || role})
            </Badge>
          ) : (
            <Button
              variant={filterAssignedOnly ? "default" : "outline"}
              size="sm"
              className="gap-1.5 text-xs h-9"
              onClick={() => setFilterAssignedOnly(!filterAssignedOnly)}
            >
              <Filter className="h-3.5 w-3.5" />
              {filterAssignedOnly ? "Showing Assigned to Me" : "Filter: Assigned to Me"}
            </Button>
          )}
        </div>
      </div>

      {isError && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-6 text-center space-y-3">
            <div className="flex items-center justify-center gap-2 text-destructive font-medium text-sm">
              <AlertCircle className="h-4 w-4" />
              <span>{formatFriendlyErrorMessage(error, "Unable to load your projects right now.")}</span>
            </div>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      )}

      {isLoading && (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1,2,3].map(i => (
            <div key={i} className="h-52 rounded-xl border bg-muted/30 animate-pulse" />
          ))}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered?.map(project => {
          const style = STATUS_STYLE[project.status] ?? STATUS_STYLE.in_progress!;
          const pAny = project as any;
          const projValue = pAny.contractValue || project.budget;
          const appBudget = pAny.approvedBudget || project.budget;

          return (
            <Link key={project.id} href={`/projects/${project.id}`}>
              <div className="group relative flex flex-col gap-0 rounded-xl border bg-card shadow-sm hover:border-primary/60 hover:shadow-md transition-all cursor-pointer overflow-hidden">
                {/* Colour accent bar */}
                <div className={`h-1 w-full ${style.bar}`} />

                <div className="flex flex-col gap-3 p-5">
                  {/* Title row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h2 className="font-semibold text-base leading-snug group-hover:text-primary transition-colors line-clamp-2">
                        {project.name}
                      </h2>
                      {project.clientName && (
                        <p className="text-sm text-muted-foreground mt-0.5 truncate">{project.clientName}</p>
                      )}
                    </div>
                    <Badge variant={style.badge} className="shrink-0 capitalize text-xs">
                      {project.status.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  {/* Meta */}
                  <div className="flex flex-col gap-1 text-xs text-muted-foreground">
                    {project.location && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{project.location}</span>
                      </div>
                    )}
                    {project.endDate && (
                      <div className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>Due {format(new Date(project.endDate), "MMM d, yyyy")}</span>
                      </div>
                    )}
                    {project.type && (
                      <div className="flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{project.type}</span>
                      </div>
                    )}
                  </div>

                  {/* Progress */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground font-medium">Progress</span>
                      <span className="font-semibold">{project.progress}%</span>
                    </div>
                    <Progress value={project.progress} className="h-1.5" />
                  </div>

                  {/* Assigned Team Badges */}
                  {(pAny.projectManager || pAny.siteEngineer || pAny.siteSupervisor || pAny.qaEngineer || pAny.subcontractor || pAny.accountant || pAny.storekeeper) && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t text-[11px]">
                      {pAny.projectManager && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-blue-50/70 text-blue-700 border-blue-200">
                          PM: {pAny.projectManager.name.split(" ")[0]}
                        </Badge>
                      )}
                      {pAny.siteEngineer && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-emerald-50/70 text-emerald-700 border-emerald-200">
                          SE: {pAny.siteEngineer.name.split(" ")[0]}
                        </Badge>
                      )}
                      {pAny.siteSupervisor && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-amber-50/70 text-amber-700 border-amber-200">
                          Sup: {pAny.siteSupervisor.name.split(" ")[0]}
                        </Badge>
                      )}
                      {pAny.qaEngineer && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-rose-50/70 text-rose-700 border-rose-200">
                          QA: {pAny.qaEngineer.name.split(" ")[0]}
                        </Badge>
                      )}
                      {pAny.subcontractor && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-orange-50/70 text-orange-700 border-orange-200">
                          Sub: {pAny.subcontractor.name.split(" ")[0]}
                        </Badge>
                      )}
                      {pAny.accountant && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-purple-50/70 text-purple-700 border-purple-200">
                          Acc: {pAny.accountant.name.split(" ")[0]}
                        </Badge>
                      )}
                      {pAny.storekeeper && (
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 bg-teal-50/70 text-teal-700 border-teal-200">
                          Store: {pAny.storekeeper.name.split(" ")[0]}
                        </Badge>
                      )}
                    </div>
                  )}

                  {/* Commercial Baselines Footer */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t">
                    {canSeeBudget ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground flex items-center gap-1">
                            <Banknote className="h-3 w-3 text-emerald-600" /> Project Value:
                          </span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {projValue ? formatMoney(projValue) : "TBD"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground flex items-center gap-1">
                            <Briefcase className="h-3 w-3 text-blue-600" /> Approved Budget:
                          </span>
                          <span className="font-medium text-muted-foreground">
                            {appBudget ? formatMoney(appBudget) : "TBD"}
                          </span>
                        </div>
                        {pAny.financialSummary && (
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Projected Spend + OH:</span>
                            <span className={pAny.financialSummary.budgetVariance < 0 ? "font-semibold text-destructive" : "font-medium text-foreground"}>
                              {formatMoney(pAny.financialSummary.totalProjectedCost)}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Users className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="font-medium">
                          {project.teamSize ? `${project.teamSize} on site` : "Site Team Active"}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-end pt-1">
                      <span className="text-xs text-primary font-medium flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        Open project <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </Link>
          );
        })}

        {filtered?.length === 0 && !isLoading && (
          <div className="col-span-full rounded-xl border border-dashed p-14 text-center text-muted-foreground bg-muted/10">
            <Building2 className="h-10 w-10 mx-auto mb-3 opacity-30 text-muted-foreground" />
            <p className="font-semibold text-foreground text-base">
              {isRestrictedRole
                ? `No projects assigned to your role (${ROLE_CONFIG[role]?.label || role})`
                : "No projects found"}
            </p>
            <p className="text-sm mt-1 max-w-md mx-auto text-muted-foreground">
              {isRestrictedRole
                ? "You only have access to projects where you are assigned as team lead or site personnel. Contact an administrator to be assigned to an active project."
                : "Create your first project or adjust your search filter."}
            </p>
          </div>
        )}
      </div>
      {canSeeBudget && (
        <PortfolioFinancialComparisonCard
          comparisons={(filtered || [])
            .map((p: any) => p.financialSummary)
            .filter(Boolean) as ProjectFinancialSnapshot[]}
        />
      )}
    </div>
  );
}
