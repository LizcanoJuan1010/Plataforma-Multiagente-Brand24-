import { fetchAllCommentsAction, fetchAllRecordsAction } from "@/lib/actions";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ComentariosClient } from "@/components/comentarios/ComentariosClient";
import { NormalizedPoliticalRecord } from "@/lib/dataMapper";

export interface CommentWithRow {
  id: string;
  recordId: string;
  user: string;
  date: string;
  text: string;
  sheetRow: number;
}

export interface IndividuoConComentarios {
  recordId: string;
  name: string;
  module: string;
  department: string;
  photoUrl: string;
  comments: CommentWithRow[];
}

export default async function ComentariosPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const [comments, allRecords] = await Promise.all([
    fetchAllCommentsAction(),
    fetchAllRecordsAction(),
  ]);

  // Build record lookup map
  const recordMap = new Map<string, NormalizedPoliticalRecord>();
  allRecords.forEach((r) => recordMap.set(r.record_id, r));

  // Group comments by recordId
  const grouped = new Map<string, CommentWithRow[]>();
  comments.forEach((c) => {
    if (!grouped.has(c.recordId)) grouped.set(c.recordId, []);
    grouped.get(c.recordId)!.push(c);
  });

  // Build structured data
  const individuos: IndividuoConComentarios[] = [];
  grouped.forEach((cmts, recordId) => {
    const record = recordMap.get(recordId);
    individuos.push({
      recordId,
      name: record?.name || recordId,
      module: record?.module || "Desconocido",
      department: record?.department || "",
      photoUrl: record?.photoUrl || "",
      comments: cmts.sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      ),
    });
  });

  // Sort by most recent comment
  individuos.sort((a, b) => {
    const dateA = a.comments[0]?.date ? new Date(a.comments[0].date).getTime() : 0;
    const dateB = b.comments[0]?.date ? new Date(b.comments[0].date).getTime() : 0;
    return dateB - dateA;
  });

  return (
    <ComentariosClient
      individuos={individuos}
      currentUser={session.user?.name || session.user?.email || "Unknown"}
      totalComments={comments.length}
    />
  );
}
