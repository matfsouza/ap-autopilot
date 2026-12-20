import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { keys, meQuery } from "@/api/queries";
import type { Me, Role } from "@/api/types";

export const ROLE_LABEL: Record<Role, string> = {
  analyst: "Analista",
  manager: "Gestor",
  director: "Diretora",
};

export function useMe(): Me {
  const { data } = useQuery(meQuery);
  if (!data) throw new Error("useMe() used outside an authenticated route");
  return data;
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) =>
      api<Me>("/auth/login", { method: "POST", json: credentials }),
    onSuccess: (me) => {
      client.clear();
      client.setQueryData(keys.me, me);
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api<unknown>("/auth/logout", { method: "POST" }),
    onSettled: () => client.clear(),
  });
}

export function canApprove(me: Me, totalCentavos: number): boolean {
  return me.role !== "analyst" && totalCentavos <= me.approvalLimitCentavos;
}
