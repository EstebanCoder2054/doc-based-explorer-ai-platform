"use client";

import dynamic from "next/dynamic";

// React Flow requires client-side only rendering
const FlowVisualizer = dynamic(() => import("@/components/FlowVisualizer"), { ssr: false });

export default function FlowPage() {
  return <FlowVisualizer />;
}
