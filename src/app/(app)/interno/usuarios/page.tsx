import { redirect } from "next/navigation";

/** A organização pelo staff agora fica na própria tela Workspaces (visão "Pessoas"). */
export default function StaffUsersPage() {
  redirect("/clientes?visao=pessoas");
}
