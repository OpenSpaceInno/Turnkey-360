import { useState } from "react";
import { MobileBottomDock } from "./mobile/MobileBottomDock";
import { MobileRoleDrawer } from "./mobile/MobileRoleDrawer";
import { FieldQuickActionSheet } from "@/components/field/FieldQuickActionSheet";

export function MobileBottomNav() {
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="md:hidden">
      <MobileBottomDock
        onOpenActionSheet={() => setActionSheetOpen(true)}
        onOpenMenuDrawer={() => setMenuOpen(true)}
      />
      <FieldQuickActionSheet open={actionSheetOpen} onOpenChange={setActionSheetOpen} />
      <MobileRoleDrawer open={menuOpen} onOpenChange={setMenuOpen} />
    </div>
  );
}

