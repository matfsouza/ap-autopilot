import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { API_BASE, ApiError } from "@/api/client";
import { keys } from "@/api/queries";
import type { ProblemDetails, UploadAccepted } from "@/api/types";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPT = ".xml,.pdf,.png,.jpg,.jpeg";
const EXTENSIONS = /\.(xml|pdf|png|jpe?g)$/i;

export type UploadState =
  | { phase: "uploading"; progress: number }
  | { phase: "done"; result: UploadAccepted }
  | { phase: "error"; message: string };

export interface UploadItem {
  key: string;
  name: string;
  size: number;
  state: UploadState;
}

/** Rejects early what the API would reject anyway, with a message a person can act on. */
export function validateFile(file: Pick<File, "name" | "size">): string | null {
  if (!EXTENSIONS.test(file.name)) return "Formato não suportado. Envie XML, PDF, PNG ou JPG.";
  if (file.size === 0) return "O arquivo está vazio.";
  if (file.size > MAX_UPLOAD_BYTES) return "Arquivo acima de 10 MB.";
  return null;
}

/** XHR instead of fetch: fetch still has no upload progress events. */
export function sendFile(file: File, onProgress: (ratio: number) => void): Promise<UploadAccepted> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/invoices`);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body: unknown = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as UploadAccepted);
        return;
      }
      const problem = body as Partial<ProblemDetails> | null;
      reject(
        new ApiError({
          type: problem?.type ?? "about:blank",
          title: problem?.title ?? "Falha no envio",
          status: xhr.status,
          ...(problem?.detail ? { detail: problem.detail } : {}),
        }),
      );
    };
    xhr.onerror = () =>
      reject(new ApiError({ type: "about:blank", title: "Sem conexão", status: 0 }));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export function useUploads() {
  const client = useQueryClient();
  const [items, setItems] = useState<UploadItem[]>([]);

  const update = (key: string, state: UploadState) =>
    setItems((current) => current.map((item) => (item.key === key ? { ...item, state } : item)));

  const upload = useCallback(
    (files: Iterable<File>) => {
      for (const file of files) {
        const key = `${file.name}:${file.size}:${crypto.randomUUID()}`;
        const invalid = validateFile(file);
        setItems((current) => [
          {
            key,
            name: file.name,
            size: file.size,
            state: invalid
              ? { phase: "error", message: invalid }
              : { phase: "uploading", progress: 0 },
          },
          ...current,
        ]);
        if (invalid) continue;
        sendFile(file, (progress) => update(key, { phase: "uploading", progress }))
          .then((result) => {
            update(key, { phase: "done", result });
            void client.invalidateQueries({ queryKey: keys.invoices });
          })
          .catch((error: unknown) =>
            update(key, {
              phase: "error",
              message: error instanceof ApiError ? (error.detail ?? error.title) : "Falha no envio",
            }),
          );
      }
    },
    [client],
  );

  const dismiss = (key: string) =>
    setItems((current) => current.filter((item) => item.key !== key));

  return { items, upload, dismiss };
}

/** Demo only: a synthetic NF-e XML to try the upload with. "novo" comes from an unknown supplier. */
export async function downloadSampleNfe(supplier: "conhecido" | "novo" = "conhecido") {
  const query = supplier === "novo" ? "?fornecedor=novo" : "";
  const response = await fetch(`${API_BASE}/demo/sample-nfe.xml${query}`, {
    credentials: "include",
  });
  if (!response.ok) return;
  const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name ?? "nfe-exemplo.xml";
  link.click();
  URL.revokeObjectURL(url);
}

/** In the demo an NF-e XML, and a DANFE PDF with text, are read for real; a photo is not. */
export function demoReading(name: string): "xml" | "pdf" | "simulated" {
  if (/\.xml$/i.test(name)) return "xml";
  if (/\.pdf$/i.test(name)) return "pdf";
  return "simulated";
}
