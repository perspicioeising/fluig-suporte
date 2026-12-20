import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/loading-state";
import { staffDirectory } from "@/modules/workspaces/staff-queries";
import { StaffDirectoryView } from "@/modules/workspaces/components/staff-directory";

export const metadata: Metadata = { title: "Usuários e workspaces", robots: { index: false, follow: false } };

export default function StaffUsersPage() {
  return (
    <section className="space-y-4">
      <Suspense fallback={<LoadingState label="Carregando pessoas e workspaces..." />}>
        <Content />
      </Suspense>
    </section>
  );
}

async function Content() {
  const directory = await staffDirectory();
  if (!directory) notFound();
  return <StaffDirectoryView directory={directory} />;
}
