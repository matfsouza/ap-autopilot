import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, API_BASE } from "@/api/client";
import { keys } from "@/api/queries";
import type { ReconciliationResult } from "@/api/types";

export const OFX_MAX_BYTES = 2 * 1024 * 1024;

export function validateStatement(file: Pick<File, "name" | "size">): string | null {
  if (!/\.ofx$/i.test(file.name)) return "Envie um extrato no formato OFX.";
  if (file.size > OFX_MAX_BYTES) return "O extrato passa de 2 MB.";
  return null;
}

export function useReconcile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return api<ReconciliationResult>("/bank-statements", { method: "POST", body });
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.reconciliations }),
        client.invalidateQueries({ queryKey: keys.invoices }),
        client.invalidateQueries({ queryKey: keys.metrics }),
      ]),
  });
}

export async function downloadSample() {
  const response = await fetch(`${API_BASE}/demo/sample-statement.ofx`, { credentials: "include" });
  if (!response.ok) return;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "extrato-exemplo.ofx";
  link.click();
  URL.revokeObjectURL(url);
}
