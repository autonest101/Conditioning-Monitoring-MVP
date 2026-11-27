/**
 * Shapes for access views/tables (Supabase). Use loose parsing — column names may vary slightly per migration.
 */

export type UserAccessViewRow = {
  auth_user_id?: string;
  tenant_id?: string | null;
  tenant_name?: string | null;
  role?: string | null;
  display_name?: string | null;
  is_super_admin?: boolean | null;
  default_home_page?: string | null;
  allow_mobile_users?: boolean | null;
};

export type TenantNavigationViewRow = {
  tenant_id?: string;
  page_key?: string;
  page_name?: string;
  route_path?: string;
  sort_order?: number | null;
  is_enabled?: boolean | null;
};

export type TenantFeatureViewRow = {
  tenant_id?: string;
  feature_key?: string;
  feature_name?: string;
  is_enabled?: boolean | null;
};

export type PageCatalogRow = {
  page_key: string;
  page_name: string;
  route_path: string;
  sort_order: number | null;
};

export type FeatureCatalogRow = {
  feature_key: string;
  feature_name: string;
  description: string | null;
  is_admin_only: boolean | null;
  is_active: boolean | null;
};

export type TenantPageAccessRow = {
  id?: string;
  tenant_id: string;
  page_key: string;
  is_enabled: boolean | null;
};

export type TenantFeatureAccessRow = {
  id?: string;
  tenant_id: string;
  feature_key: string;
  is_enabled: boolean | null;
};

export type TenantRow = {
  id: string;
  name: string;
  slug?: string | null;
  location?: string | null;
  created_at?: string;
};

export type TenantSettingsRow = {
  tenant_id: string;
  allow_mobile_users?: boolean | null;
  default_home_page?: string | null;
  [key: string]: unknown;
};

export type UserProfileRow = {
  id: string;
  auth_user_id?: string | null;
  tenant_id?: string | null;
  email?: string | null;
  display_name?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  created_at?: string;
};

/** Normalized app role for routing and guards. */
export type NormalizedRole = "admin" | "client" | "";
