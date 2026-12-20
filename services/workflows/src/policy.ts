import type { tenants } from "@ap/db";
import { centavos, defineApprovalPolicy, type ApprovalPolicy } from "@ap/domain";

type TenantRow = Pick<
  typeof tenants.$inferSelect,
  | "autoApproveLimitCentavos"
  | "managerLimitCentavos"
  | "directorLimitCentavos"
  | "dualApprovalAboveCentavos"
>;

export function policyFor(tenant: TenantRow): ApprovalPolicy {
  return defineApprovalPolicy({
    autoApproveLimit: centavos(tenant.autoApproveLimitCentavos),
    limits: {
      analyst: centavos(0),
      manager: centavos(tenant.managerLimitCentavos),
      director:
        tenant.directorLimitCentavos === null ? null : centavos(tenant.directorLimitCentavos),
    },
    ...(tenant.dualApprovalAboveCentavos === null
      ? {}
      : { dualApprovalAbove: centavos(tenant.dualApprovalAboveCentavos) }),
  });
}

/**
 * Each person also has an individual limit. It can only narrow the role
 * limit, so the policy is tightened for that one call.
 */
export function policyForUser(
  policy: ApprovalPolicy,
  role: keyof ApprovalPolicy["limits"],
  userLimit: number,
): ApprovalPolicy {
  const roleLimit = policy.limits[role];
  const limit = roleLimit === null ? userLimit : Math.min(roleLimit, userLimit);
  return { ...policy, limits: { ...policy.limits, [role]: centavos(limit) } };
}
