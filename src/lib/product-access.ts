export type ProductScopedAdmin = {
  role: string;
  profile: unknown;
};

/**
 * Returns null for unrestricted server/owner admins. For subadmins it returns
 * the explicit allow-list; an empty set means no product access.
 */
export function assignedProductSet(admin: ProductScopedAdmin): Set<string> | null {
  if (admin.role !== "subadmin") return null;
  const profile = admin.profile as { assigned_product_ids?: unknown } | null;
  const values = Array.isArray(profile?.assigned_product_ids)
    ? profile!.assigned_product_ids
    : [];
  return new Set(
    values
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function canAccessProductIds(
  admin: ProductScopedAdmin,
  productIds: string[]
): boolean {
  const allowed = assignedProductSet(admin);
  if (allowed === null) return true;
  // Fail closed: a subadmin with no assignment, or a key with no product
  // association, must never gain access through an empty-list condition.
  return productIds.length > 0 && productIds.every((id) => allowed.has(id.toLowerCase()));
}
