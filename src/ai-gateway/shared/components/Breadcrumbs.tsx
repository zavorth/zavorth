"use client";

/**
 * Breadcrumbs
 *
 * ZavorthControl breadcrumb navigation component. Automatically generates
 * breadcrumbs from the current path with friendly labels.
 * Uses usePathname() internally — no props needed.
 *
 * Usage:
 *   <Breadcrumbs />
 */

import { usePathname } from "next/navigation";
import Link from "next/link";
import { IconChevronRight } from "@tabler/icons-react";

const PATH_LABELS = {
  zavorthControl: "ZavorthControl",
  providers: "Providers",
  combos: "Combos",
  settings: "Settings",
  logs: "Logs",
  "audit-log": "Audit Log",
  console: "Console",
  logger: "Logger",
  translator: "Translator",
  playground: "Playground",
  add: "Add",
  edit: "Edit",
  keys: "API Keys",
  models: "Models",
};

function getLabel(segment: string) {
  return PATH_LABELS[segment] || segment.charAt(0).toUpperCase() + segment.slice(1);
}

export default function Breadcrumbs() {
  const pathname = usePathname();
  if (!pathname || pathname === "/zavorthControl") return null;

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((seg, idx) => ({
    label: getLabel(seg),
    href: "/" + segments.slice(0, idx + 1).join("/"),
    isLast: idx === segments.length - 1,
  }));

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-text-secondary px-4 py-2 mb-2">
      {crumbs.map((crumb, i) => (
        <span key={crumb.href} className="flex items-center gap-2">
          {i > 0 && (
            <IconChevronRight className="w-3 h-3" aria-hidden="true" />
          )}
          {crumb.isLast ? (
            <span aria-current="page" className="text-text-primary font-medium">
              {crumb.label}
            </span>
          ) : (
            <Link
              href={crumb.href}
              className="text-text-secondary no-underline transition-colors duration-150 hover:text-accent"
            >
              {crumb.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
