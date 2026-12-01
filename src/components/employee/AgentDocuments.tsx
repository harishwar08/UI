"use client";

import Link from "next/link";
import { useState } from "react";

import { KnowledgeDocuments } from "@/components/rag/KnowledgeDocuments";
import type { AiEmployee } from "@/lib/database.types";

import { EmployeeHeader, EmployeeSetupPending } from "./EmployeeHeader";

// The Knowledge base page: one agent's documents at a time, picked at the top. They are the same
// list as in that agent's Agent Memory in the Studio, so an upload here shows there too.
export function AgentDocuments({ employees }: { employees: AiEmployee[] }) {
  const [selectedId, setSelectedId] = useState(employees[0]?.id ?? "");
  const selected = employees.find((e) => e.id === selectedId) ?? employees[0];

  if (!selected) return <EmployeeSetupPending />;

  return (
    <div className="space-y-6">
      <EmployeeHeader
        employees={employees}
        selectedEmployee={selected}
        onSelect={setSelectedId}
        actions={
          <Link href={`/dashboard/studio/agents/${selected.id}?tab=training`} className="text-xs font-semibold text-accent hover:underline">
            Open Agent Memory
          </Link>
        }
      />
      {/* Keyed so another agent starts from its own list, not the last one's. */}
      <KnowledgeDocuments key={selected.id} employeeId={selected.id} employeeName={selected.name} />
    </div>
  );
}
