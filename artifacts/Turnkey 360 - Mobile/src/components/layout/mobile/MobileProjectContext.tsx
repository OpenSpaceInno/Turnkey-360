import { createContext, useContext, useState, useEffect, useMemo, useCallback, type ReactNode } from "react";
import { useListProjects } from "@workspace/api-client-react";
import { detectDeviceGps, getCachedDeviceGps, type DeviceGpsCoordinates } from "@/lib/deviceLocation";

interface MobileProjectContextValue {
  projects: any[];
  projectCount: number;
  hasAssignedProjects: boolean;
  isLoadingProjects: boolean;
  activeProjectId: number | undefined;
  activeProjectName: string;
  activeProject: any | null;
  selectProject: (id: number, name: string) => void;
  openProjectSheet: () => void;
  deviceGps: DeviceGpsCoordinates | null;
  refreshDeviceGps: (forceFresh?: boolean) => Promise<DeviceGpsCoordinates | null>;
}

const MobileProjectContext = createContext<MobileProjectContextValue | null>(null);

export function MobileProjectProvider({
  children,
  onOpenSheet,
}: {
  children: ReactNode;
  onOpenSheet: () => void;
}) {
  const { data: rawProjects, isLoading: isLoadingProjects } = useListProjects();
  const projects = Array.isArray(rawProjects) ? rawProjects : [];

  const [activeProjectId, setActiveProjectId] = useState<number | undefined>(() => {
    try {
      const saved = localStorage.getItem("kanak_active_project_id");
      return saved ? Number(saved) : undefined;
    } catch {
      return undefined;
    }
  });

  const [activeProjectName, setActiveProjectName] = useState<string>(() => {
    try {
      return localStorage.getItem("kanak_active_project_name") || "Choose Site";
    } catch {
      return "Choose Site";
    }
  });

  const [deviceGps, setDeviceGps] = useState<DeviceGpsCoordinates | null>(() => getCachedDeviceGps());

  const refreshDeviceGps = useCallback(async (forceFresh = false) => {
    const coords = await detectDeviceGps({ forceFresh });
    if (coords) setDeviceGps(coords);
    return coords;
  }, []);

  useEffect(() => {
    refreshDeviceGps(false).catch(() => {});
  }, [refreshDeviceGps]);

  useEffect(() => {
    if (isLoadingProjects) return;

    if (projects.length === 0) {
      if (activeProjectId !== undefined) setActiveProjectId(undefined);
      if (activeProjectName !== "No project assigned") setActiveProjectName("No project assigned");
      try {
        localStorage.removeItem("kanak_active_project_id");
        localStorage.removeItem("kanak_active_project_name");
      } catch {}
      return;
    }

    const matched = activeProjectId
      ? projects.find((p: any) => p.id === activeProjectId)
      : null;

    if (matched) {
      if (matched.name !== activeProjectName) {
        setActiveProjectName(matched.name);
        try {
          localStorage.setItem("kanak_active_project_name", matched.name);
        } catch {}
      }
      return;
    }

    const fallback =
      projects.find((p: any) => p.status === "execution") || projects[0];
    if (fallback) {
      setActiveProjectId(fallback.id);
      setActiveProjectName(fallback.name);
      try {
        localStorage.setItem("kanak_active_project_id", String(fallback.id));
        localStorage.setItem("kanak_active_project_name", fallback.name);
      } catch {}
    }
  }, [projects, isLoadingProjects, activeProjectId, activeProjectName]);

  const selectProject = (id: number, name: string) => {
    setActiveProjectId(id);
    setActiveProjectName(name);
    try {
      localStorage.setItem("kanak_active_project_id", String(id));
      localStorage.setItem("kanak_active_project_name", name);
    } catch {}
  };

  const activeProject = useMemo(() => {
    if (projects.length === 0) return null;
    return (
      projects.find((p: any) => p.id === activeProjectId) ||
      projects.find((p: any) => p.status === "execution") ||
      projects[0]
    );
  }, [projects, activeProjectId]);

  return (
    <MobileProjectContext.Provider
      value={{
        projects,
        projectCount: projects.length,
        hasAssignedProjects: projects.length > 0,
        isLoadingProjects,
        activeProjectId: activeProject?.id,
        activeProjectName: isLoadingProjects
          ? "Loading sites..."
          : projects.length === 0
            ? "No project assigned"
            : activeProject?.name || activeProjectName,
        activeProject,
        selectProject,
        openProjectSheet: onOpenSheet,
        deviceGps,
        refreshDeviceGps,
      }}
    >
      {children}
    </MobileProjectContext.Provider>
  );
}

export function useMobileProject(): MobileProjectContextValue {
  const ctx = useContext(MobileProjectContext);
  if (!ctx) {
    return {
      projects: [],
      projectCount: 0,
      hasAssignedProjects: false,
      isLoadingProjects: false,
      activeProjectId: undefined,
      activeProjectName: "No project assigned",
      activeProject: null,
      selectProject: () => {},
      openProjectSheet: () => {},
      deviceGps: null,
      refreshDeviceGps: async () => null,
    };
  }
  return ctx;
}
