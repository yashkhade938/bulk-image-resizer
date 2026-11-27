// Centralized Role-Based Access Control (RBAC) System
(function (global) {
  const ROLES = {
    SUPER_ADMIN: "super_admin",
    ADMIN: "admin",
    MANAGER: "manager",
    STAFF: "staff",
    VIEWER: "viewer"
  };

  const ROLE_LABELS = {
    super_admin: "Super Admin",
    admin: "Admin",
    manager: "Manager",
    staff: "Staff",
    viewer: "Viewer"
  };

  const ROLE_BADGE_CLASSES = {
    super_admin: "bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold",
    admin: "bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold",
    manager: "bg-purple-500/20 text-purple-300 border border-purple-500/40 font-medium",
    staff: "bg-teal-500/20 text-teal-300 border border-teal-500/40 font-medium",
    viewer: "bg-slate-500/20 text-slate-300 border border-slate-500/40"
  };

  // Centralized Permission Matrix
  const PERMISSIONS = {
    super_admin: ["*"], // Wildcard: Full unrestricted access
    admin: [
      "dashboard.view",
      "users.view",
      "users.create",
      "users.edit",
      "site_controls.manage",
      "content.manage",
      "analytics.view",
      "processing.view",
      "audit.view"
    ],
    manager: [
      "dashboard.view",
      "users.view",
      "content.manage",
      "analytics.view",
      "processing.view"
    ],
    staff: [
      "dashboard.view",
      "content.manage",
      "processing.view"
    ],
    viewer: [
      "dashboard.view",
      "analytics.view"
    ]
  };

  // Required permissions per dashboard view tab
  const VIEW_PERMISSIONS = {
    overview: "dashboard.view",
    adminUsers: "users.view",
    websiteUsers: "users.view",
    users: "users.view",
    analytics: "analytics.view",
    siteControls: "site_controls.manage",
    contentManager: "content.manage",
    processingMonitor: "processing.view",
    bulkResizer: "processing.view",
    accessTokens: "audit.view",
    activityTimeline: "audit.view"
  };

  function hasRole(userDoc, roleName) {
    if (!userDoc || userDoc.status === "suspended") return false;
    return (userDoc.role || "viewer") === roleName;
  }

  function hasPermission(userDoc, permissionKey) {
    if (!userDoc || userDoc.status === "suspended") return false;
    const role = userDoc.role || "viewer";
    const userPermissions = PERMISSIONS[role] || [];

    if (userPermissions.includes("*")) return true;
    return userPermissions.includes(permissionKey);
  }

  function canAccessView(userDoc, viewName) {
    const requiredPermission = VIEW_PERMISSIONS[viewName] || "dashboard.view";
    return hasPermission(userDoc, requiredPermission);
  }

  function getRoleLabel(role) {
    return ROLE_LABELS[role] || "Viewer";
  }

  function getRoleBadgeClass(role) {
    return ROLE_BADGE_CLASSES[role] || ROLE_BADGE_CLASSES.viewer;
  }

  global.YK_RBAC = {
    ROLES,
    ROLE_LABELS,
    ROLE_BADGE_CLASSES,
    PERMISSIONS,
    VIEW_PERMISSIONS,
    hasRole,
    hasPermission,
    canAccessView,
    getRoleLabel,
    getRoleBadgeClass
  };
})(typeof window !== "undefined" ? window : globalThis);
