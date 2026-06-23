"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Zap } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Chat" },
  // { href: "/agent", label: "LangGraph Agent" },
  { href: "/chunks", label: "Chunk Explorer" },
  { href: "/flow", label: "Flow Visualizer" },
  { href: "/metrics", label: "Observability" },
];

export function NavBar() {
  const pathname = usePathname();

  return (
    <header className="border-b border-border bg-card/50 backdrop-blur sticky top-0 z-50">
      <div className="container mx-auto px-4 max-w-5xl flex items-center h-14 gap-8">
        <Link href="/" className="flex items-center gap-2 font-semibold text-sm">
          <Zap className="h-4 w-4 text-yellow-400" />
          <span className="text-foreground">QIRA Explorer</span>
          <span className="text-muted-foreground font-normal">by Quanta</span>
        </Link>

        <nav className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "px-3 py-1.5 rounded-md text-sm transition-colors",
                pathname === item.href
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
