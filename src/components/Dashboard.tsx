"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import type { LicenseKey, Product } from "@/lib/types";
import { formatDuration } from "@/lib/types";
import AdminTools from "@/components/AdminTools";
import AdminCenter from "@/components/AdminCenter";
import GetkeyCustomPanel from "@/components/GetkeyCustomPanel";
import ResetKeyCenter from "@/components/ResetKeyCenter";
import WorkspaceHub from "@/components/WorkspaceHub";
import GlobalCommandPalette from "@/components/GlobalCommandPalette";
import InternalHub from "@/components/InternalHub";
import InternalMessageToast from "@/components/InternalMessageToast";
import SupportHub from "@/components/SupportHub";
import FeatureCenter from "@/components/FeatureCenter";
import EcosystemCenter from "@/components/EcosystemCenter";
import GovernanceCenter from "@/components/GovernanceCenter";
import PluginMarketplace from "@/components/PluginMarketplace";
import DatabaseExplorer from "@/components/DatabaseExplorer";
import NewsBoard from "@/components/NewsBoard";
import OwnerManager from "@/components/OwnerManager";
import ManagerExpansion from "@/components/ManagerExpansion";
import ManagerPlatformStudio from "@/components/ManagerPlatformStudio";
import FeatureSuite from "@/components/FeatureSuite";
import {
  PRODUCT_INTEGRATION_PROMPT,
  PRODUCT_INTEGRATION_PROMPT_FILENAME,
} from "@/lib/integrationPrompt";
import {
  Sparkles,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  LogOut,
  Copy,
  Trash2,
  Ban,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  Clock3,
  Layers3,
  Package,
  BookOpen,
  Menu,
  X,
  Pencil,
  Eye,
  Download,
  Power,
  ShieldOff,
  Link2,
  Users,
  Newspaper,
} from "lucide-react";

type Tab = "overview" | "keys" | "products" | "devices" | "bulk" | "guide" | "shortlinks" | "getkey" | "getkey-custom" | "admin" | "workspace" | "internal" | "subadmins" | "owners" | "modders" | "support" | "news" | "ecosystem" | "governance" | "plugins" | "database" | "expansion" | "platform" | "featureSuite";

type DeviceRow = {
  id: string;
  license_id: string;
  device_id: string;
  device_name: string | null;
  first_seen_at: string;
  last_seen_at: string;
  revoked: boolean;
  banned: boolean;
  revoked_at: string | null;
  license_key: string | null;
  license_status: string | null;
  device_limit: number | null;
  product_ids: string[];
};

type ShortlinkRow = {
  id: string;
  key: string;
  status: string;
  created_at: string;
  expires_at: string | null;
  short_url: string | null;
  shortlink_created_at: string | null;
  shortlink_status: "linked" | "unlinked";
  source: "manual" | "link4m" | null;
  key_page_url: string | null;
};

type GenerateItem = { id: string; key: string };
type GenerateResult = {
  key: string;
  short_url?: string;
  key_page_url?: string;
  error?: string;
};

type BulkResult = {
  success_count: number;
  failed_count: number;
  keys: string[];
  device_limit: number;
  is_permanent: boolean;
  duration_seconds: number | null;
  status: string;
};

const fmt = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("vi-VN") : "—";

export default function Dashboard() {
  const supabase = useMemo(() => createClient(), []);
  const [session, setSession] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<LicenseKey[]>([]);
  const [giveawayKeys, setGiveawayKeys] = useState<LicenseKey[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [loginOtpRequestId, setLoginOtpRequestId] = useState("");
  const [loginOtpCode, setLoginOtpCode] = useState("");
  const [password, setPassword] = useState("");
  const [loginMode, setLoginMode] = useState<"ssh"|"device"|"password"|"email">("device");
  const [sshRole, setSshRole] = useState<"server"|"owner">("server");
  const [sshUsername, setSshUsername] = useState("");
  const [sshLoginCode, setSshLoginCode] = useState("");
  const [sshPublicKey, setSshPublicKey] = useState("");
  const [sshLoginPending, setSshLoginPending] = useState(false);
  const [ownerSshStep, setOwnerSshStep] = useState(false);
  const [deviceRole, setDeviceRole] = useState<"server"|"owner">("server");
  const [deviceUsername, setDeviceUsername] = useState("");
  const [deviceEmail, setDeviceEmail] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [issuedDeviceCode, setIssuedDeviceCode] = useState("");
  const [deviceCode, setDeviceCode] = useState("");
  const [deviceRequestId, setDeviceRequestId] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");
  const [tab, setTab] = useState<Tab>("keys");
  const [managementTab, setManagementTab] = useState("maintenance");
  const [hubInitialSection, setHubInitialSection] = useState("gifts");
  const [openIdentityProfile, setOpenIdentityProfile] = useState(false);
  const [access, setAccess] = useState<{isOwner:boolean;role:string;permissions:string[]}|null>(null);
  const isOwner = access?.isOwner === true;
  const isOwnerAccount = access?.role === "manager_owner";
  const canManageModders = isOwner || isOwnerAccount;
  const impliedPermissions: Record<string,string> = { "keys.view":"keys.manage", "products.view":"products.manage", "devices.view":"devices.manage", "getkey.view":"getkey.manage", "shortlinks.view":"shortlinks.manage" };
  const hasPermission = (permission:string) => isOwner || !!access?.permissions.includes(permission) || (!!impliedPermissions[permission] && !!access?.permissions.includes(impliedPermissions[permission]));
  const [showCreate, setShowCreate] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Create key form
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [days, setDays] = useState("30");
  const [hours, setHours] = useState("0");
  const [minutes, setMinutes] = useState("0");
  const [seconds, setSeconds] = useState("0");
  const [permanent, setPermanent] = useState(false);
  const [deviceLimit, setDeviceLimit] = useState("1");
  const [newKeyLabel, setNewKeyLabel] = useState("NORMAL");
  const [giveawayProduct, setGiveawayProduct] = useState("");
  const [giveawayQuantity, setGiveawayQuantity] = useState("1");
  const [giveawayDays, setGiveawayDays] = useState("7");
  const [giveawayHours, setGiveawayHours] = useState("0");
  const [giveawayMinutes, setGiveawayMinutes] = useState("0");
  const [giveawaySeconds, setGiveawaySeconds] = useState("0");
  const [giveawayDeviceLimit, setGiveawayDeviceLimit] = useState("1");
  const [giveawayPermanent, setGiveawayPermanent] = useState(false);
  const [transferTargets, setTransferTargets] = useState<Record<string, string>>({});

  // Product form
  const [prodName, setProdName] = useState("");
  const [prodId, setProdId] = useState("");
  const [prodDescription, setProdDescription] = useState("");
  const [prodVersion, setProdVersion] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productStatusFilter, setProductStatusFilter] = useState("all");
  const [apiProduct, setApiProduct] = useState<Product | null>(null);
  const [apiLinks, setApiLinks] = useState<any[]>([]);
  const [apiToken, setApiToken] = useState("");
  const [apiLink, setApiLink] = useState("");
  const [apiBusy, setApiBusy] = useState(false);

  // Quản lý thiết bị
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [deviceQuery, setDeviceQuery] = useState("");
  const [deviceProductFilter, setDeviceProductFilter] = useState("all");

  // Shortlink inventory (manual import; no provider automation)
  const [shortlinkRows, setShortlinkRows] = useState<ShortlinkRow[]>([]);
  const [shortlinkQuery, setShortlinkQuery] = useState("");
  const [shortlinkFilter, setShortlinkFilter] = useState("all");
  const [shortlinkImport, setShortlinkImport] = useState("");
  const [shortlinkStats, setShortlinkStats] = useState({ total: 0, linked: 0, unlinked: 0 });

  // GetKey Link4m inventory
  const [getkeyRows, setGetkeyRows] = useState<any[]>([]);
  const [getkeyProduct, setGetkeyProduct] = useState("");
  const [getkeyLinks, setGetkeyLinks] = useState("");
  const [selectedGetkeyIds, setSelectedGetkeyIds] = useState<Set<string>>(new Set());

  // Link4m auto-generation (progress is driven client-side, one call per key)
  const [genQuantity, setGenQuantity] = useState("10");
  const [genRunning, setGenRunning] = useState(false);
  const [genProgress, setGenProgress] = useState({ done: 0, total: 0, success: 0, fail: 0 });
  const [genResults, setGenResults] = useState<GenerateResult[]>([]);
  const [genWarning, setGenWarning] = useState("");

  // Bulk delete (Danh sách Key tab)
  const [selectedKeyIds, setSelectedKeyIds] = useState<Set<string>>(new Set());

  // Tạo Key hàng loạt
  const [bulkQuantity, setBulkQuantity] = useState("10");
  const [bulkProducts, setBulkProducts] = useState<string[]>([]);
  const [bulkDeviceLimit, setBulkDeviceLimit] = useState("1");
  const [bulkDays, setBulkDays] = useState("30");
  const [bulkHours, setBulkHours] = useState("0");
  const [bulkMinutes, setBulkMinutes] = useState("0");
  const [bulkSeconds, setBulkSeconds] = useState("0");
  const [bulkPermanent, setBulkPermanent] = useState(false);
  const [bulkNotes, setBulkNotes] = useState("");
  const [bulkStatus, setBulkStatus] = useState("active");
  const [bulkResult, setBulkResult] = useState<BulkResult | null>(null);

  // Detail / renew modals
  const [detailKey, setDetailKey] = useState<LicenseKey | null>(null);
  const [renewKey, setRenewKey] = useState<LicenseKey | null>(null);
  const [editLimitKey, setEditLimitKey] = useState<LicenseKey | null>(null);
  const [newLimit, setNewLimit] = useState("1");
  const [rDays, setRDays] = useState("30");
  const [rHours, setRHours] = useState("0");
  const [rMinutes, setRMinutes] = useState("0");
  const [rSeconds, setRSeconds] = useState("0");
  const [rPermanent, setRPermanent] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    const authRole = (session as any)?.user?.app_metadata?.role;
    if (!session || (authRole !== "admin" && authRole !== "admin_owner") || sshLoginPending || ownerSshStep) return;
    let active = true;
    let loggingOut = false;
    const checkSshSession = async () => {
      try {
        const response = await fetch("/api/auth/ssh/status", { cache: "no-store" });
        if (!response.ok && active && !loggingOut) {
          const data = await response.json().catch(() => ({}));
          if (response.status === 401 || response.status === 403) {
            loggingOut = true;
            setError(data.error || "Bạn đang log lậu. Phiên SSH đã bị thu hồi.");
            await supabase.auth.signOut();
            if (active) {
              setSession(null);
              setAccess(null);
              setKeys([]);
              setProducts([]);
            }
          }
        }
      } catch {}
    };
    void checkSshSession();
    const timer = window.setInterval(() => { void checkSshSession(); }, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [session, supabase, sshLoginPending, ownerSshStep]);

  useEffect(() => {
    if (!session) { setAccess(null); return; }
    if (ownerSshStep) return; // Owner has a password session but has not completed SSH yet.
    let active = true;
    fetch("/api/internal/access").then(async res => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không tải được quyền tài khoản.");
      if (active) {
        setAccess({ isOwner: data.isOwner === true, role: data.role || (data.isOwner ? "owner" : "subadmin"), permissions: data.permissions || [] });
        if (data.isOwner !== true && !(data.permissions || []).includes("keys.view") && !(data.permissions || []).includes("keys.manage")) setTab((data.permissions || []).includes("modders.manage") ? "modders" : "internal");
      }
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Không tải được quyền."); });
    return () => { active = false; };
  }, [session, ownerSshStep]);

  const loadKeys = useCallback(async () => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (productFilter !== "all") params.set("product_id", productFilter);
    if (query.trim()) params.set("q", query.trim());
    const res = await fetch("/api/keys?" + params.toString());
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không tải được Key.");
      return;
    }
    const nextKeys: LicenseKey[] = data.keys || [];
    setKeys(nextKeys);
    setError("");
    // Drop any selected id that no longer exists in the current list.
    const validIds = new Set(nextKeys.map((k) => k.id));
    setSelectedKeyIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) next.add(id);
      });
      return next;
    });
  }, [statusFilter, productFilter, query]);

  const loadGiveawayKeys = useCallback(async () => {
    const res = await fetch("/api/keys?type=giveaway");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { flash(data.error || "Không tải được Keygive.", true); return; }
    setGiveawayKeys(data.keys || []);
  }, []);

  useEffect(() => {
    if (session && tab === "admin" && managementTab === "keygive") {
      void loadGiveawayKeys();
    }
  }, [session, tab, managementTab, loadGiveawayKeys]);

  const loadProducts = useCallback(async () => {
    const params = new URLSearchParams();
    if (productQuery.trim()) params.set("q", productQuery.trim());
    if (productStatusFilter !== "all") params.set("status", productStatusFilter);
    const res = await fetch("/api/products?" + params.toString());
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không tải được sản phẩm.");
      return;
    }
    setProducts(data.products || []);
  }, [productQuery, productStatusFilter]);

  async function openProductApi(product: Product) {
    setApiProduct(product); setApiToken(""); setApiLink(""); setApiLinks([]); setApiBusy(true);
    try {
      const res = await fetch("/api/products/" + encodeURIComponent(product.id) + "/api-link", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không tải được API sản phẩm.");
      setApiLinks(data.links || []);
    } catch (err) { flash(err instanceof Error ? err.message : "Không tải được API sản phẩm.", true); }
    finally { setApiBusy(false); }
  }

  async function createProductApi(rotate = false) {
    if (!apiProduct) return;
    if (rotate && !confirm("Tạo API Link mới sẽ thu hồi API Link đang hoạt động. Tiếp tục?")) return;
    setApiBusy(true);
    try {
      const res = await fetch("/api/products/" + encodeURIComponent(apiProduct.id) + "/api-link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rotate ? { rotate: true } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không tạo được API Link.");
      setApiToken(data.token || ""); setApiLink(data.api_link || "");
      flash("Đã tạo API Link cho " + apiProduct.name + ".");
      const refreshed = await fetch("/api/products/" + encodeURIComponent(apiProduct.id) + "/api-link", { cache: "no-store" });
      const refreshedData = await refreshed.json().catch(() => ({}));
      if (refreshed.ok) setApiLinks(refreshedData.links || []);
    } catch (err) { flash(err instanceof Error ? err.message : "Không tạo được API Link.", true); }
    finally { setApiBusy(false); }
  }

  async function revokeProductApi() {
    if (!apiProduct || !confirm("Thu hồi API Link đang hoạt động của sản phẩm này?")) return;
    setApiBusy(true);
    try {
      const res = await fetch("/api/products/" + encodeURIComponent(apiProduct.id) + "/api-link", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Không thu hồi được API Link.");
      setApiToken(""); setApiLink(""); flash("Đã thu hồi " + (data.revoked || 0) + " API Link.");
      const refreshed = await fetch("/api/products/" + encodeURIComponent(apiProduct.id) + "/api-link", { cache: "no-store" });
      const refreshedData = await refreshed.json().catch(() => ({}));
      if (refreshed.ok) setApiLinks(refreshedData.links || []);
    } catch (err) { flash(err instanceof Error ? err.message : "Không thu hồi được API Link.", true); }
    finally { setApiBusy(false); }
  }

  async function copyApiValue(value: string) {
    try { await navigator.clipboard.writeText(value); flash("Đã sao chép."); }
    catch { window.prompt("Sao chép nội dung này:", value); }
  }

  const loadDevices = useCallback(async () => {
    const params = new URLSearchParams();
    if (deviceQuery.trim()) params.set("q", deviceQuery.trim());
    if (deviceProductFilter !== "all") params.set("product_id", deviceProductFilter);
    const res = await fetch("/api/devices?" + params.toString());
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Không tải được thiết bị.");
      return;
    }
    setDevices(data.devices || []);
  }, [deviceQuery, deviceProductFilter]);

  useEffect(() => {
    if (session && access) {
      if (hasPermission("keys.view")) loadKeys();
      if (hasPermission("products.view")) loadProducts();
    }
  }, [session, access, loadKeys, loadProducts]);

  const loadShortlinks = useCallback(async () => {
    const params = new URLSearchParams();
    if (shortlinkQuery.trim()) params.set("q", shortlinkQuery.trim());
    if (shortlinkFilter !== "all") params.set("status", shortlinkFilter);
    const res = await fetch("/api/shortlinks?" + params.toString());
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Không tải được Shortlink."); return; }
    setShortlinkRows(data.rows || []);
    setShortlinkStats(data.stats || { total: 0, linked: 0, unlinked: 0 });
  }, [shortlinkQuery, shortlinkFilter]);

  const loadGetkeyLinks = useCallback(async () => {
    const res = await fetch("/api/getkey-links");
    const data = await res.json();
    if (!res.ok) { flash(data.error || "Không tải được kho GetKey.", true); return; }
    const rows = data.rows || [];
    setGetkeyRows(rows);
    const validIds = new Set(rows.map((row: any) => row.id));
    setSelectedGetkeyIds((prev) => new Set([...prev].filter((id) => validIds.has(id))));
  }, []);

  function toggleGetkeySelection(id: string) {
    setSelectedGetkeyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllGetkeyLinks() {
    setSelectedGetkeyIds((prev) =>
      getkeyRows.length > 0 && getkeyRows.every((row) => prev.has(row.id))
        ? new Set()
        : new Set(getkeyRows.map((row) => row.id))
    );
  }

  async function deleteGetkeyLinks(all = false, selectedIds?: string[]) {
    const ids = selectedIds ?? Array.from(selectedGetkeyIds);
    if (!all && !ids.length) {
      flash("Hãy chọn ít nhất một link để xóa.", true);
      return;
    }
    const description = all ? "toàn bộ link trong kho GetKey" : ids.length + " link đã chọn";
    if (!confirm("Xóa " + description + "? Hành động này không thể hoàn tác.")) return;

    setBusy(true);
    try {
      const res = await fetch("/api/getkey-links", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(all ? { all: true } : { ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash(data.error || "Xóa link GetKey thất bại.", true);
        return;
      }
      setSelectedGetkeyIds(new Set());
      flash("Đã xóa " + (data.deleted || 0) + " link khỏi kho GetKey.");
      await loadGetkeyLinks();
    } catch {
      flash("Lỗi mạng khi xóa link GetKey.", true);
    } finally {
      setBusy(false);
    }
  }

  async function addGetkeyLinks() {
    const links = getkeyLinks.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (!getkeyProduct) { flash("Vui lòng chọn sản phẩm.", true); return; }
    if (!links.length) { flash("Vui lòng nhập ít nhất một link Link4m.", true); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/getkey-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: getkeyProduct, links }),
      });
      const data = await res.json();
      if (!res.ok) { flash(data.error || "Không thể thêm link vào kho.", true); return; }
      setGetkeyLinks("");
      flash(`Đã thêm ${data.inserted || 0} link; bỏ qua ${data.skipped || 0} link trùng.`);
      await loadGetkeyLinks();
    } catch {
      flash("Lỗi mạng khi thêm link GetKey.", true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (session && tab === "getkey") loadGetkeyLinks();
  }, [session, tab, loadGetkeyLinks]);

  useEffect(() => {
    if (session && tab === "shortlinks") loadShortlinks();
  }, [session, tab, loadShortlinks]);

  async function generateShortlinks() {
    const quantity = Number(genQuantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      flash("Số lượng phải là số nguyên dương.", true);
      return;
    }

    setGenRunning(true);
    setGenResults([]);
    setGenWarning("");
    setGenProgress({ done: 0, total: 0, success: 0, fail: 0 });

    const pendingRes = await fetch(`/api/shortlinks/pending?limit=${quantity}`);
    const pendingData = await pendingRes.json();
    if (!pendingRes.ok) {
      flash(pendingData.error || "Không lấy được danh sách Key.", true);
      setGenRunning(false);
      return;
    }

    const items: GenerateItem[] = pendingData.items || [];
    const totalUnlinked: number = pendingData.total_unlinked ?? items.length;

    if (!items.length) {
      flash("Không còn Key nào chưa có Shortlink.", true);
      setGenRunning(false);
      return;
    }

    if (totalUnlinked < quantity) {
      setGenWarning(
        `Chỉ còn ${totalUnlinked} Key chưa có Shortlink (yêu cầu ${quantity}). Hệ thống sẽ chỉ tạo ${items.length} link.`
      );
    }

    setGenProgress({ done: 0, total: items.length, success: 0, fail: 0 });

    const results: GenerateResult[] = [];
    let success = 0;
    let fail = 0;

    for (const item of items) {
      try {
        const res = await fetch("/api/shortlinks/generate-one", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ license_id: item.id }),
        });
        const data = await res.json();
        if (!res.ok) {
          fail++;
          results.push({ key: item.key, error: data.error || "Lỗi không xác định." });
        } else {
          success++;
          results.push({
            key: item.key,
            short_url: data.short_url,
            key_page_url: data.key_page_url,
          });
        }
      } catch {
        fail++;
        results.push({ key: item.key, error: "Lỗi mạng khi gọi API." });
      }
      setGenProgress({ done: results.length, total: items.length, success, fail });
      setGenResults([...results]);
    }

    setGenRunning(false);
    flash(
      `Hoàn tất tạo Shortlink: ${success} thành công, ${fail} thất bại.`,
      success === 0 && fail > 0
    );
    loadShortlinks();
  }

  useEffect(() => {
    if (session && tab === "devices") {
      loadDevices();
    }
  }, [session, tab, loadDevices]);

  function flash(msg: string, isError = false) {
    if (isError) {
      setError(msg);
      setNotice("");
    } else {
      setNotice(msg);
      setError("");
    }
    setTimeout(() => {
      setNotice("");
      setError("");
    }, 5000);
  }

  // Owner step 2: verify the SSH login code against the password session, then leave the gate.
  async function completeOwnerSsh(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data: { session: current } } = await supabase.auth.getSession();
      if (!current?.access_token) throw new Error("Phiên mật khẩu đã hết hạn. Đăng nhập lại.");
      const response = await fetch("/api/auth/ssh/complete", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_token: sshLoginCode.trim(), access_token: current.access_token }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Mã SSH không hợp lệ.");
      setOwnerSshStep(false);
      setSshLoginCode("");
      setNotice("Đăng nhập Owner thành công.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xác minh được SSH.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelOwnerSsh() {
    await supabase.auth.signOut();
    setOwnerSshStep(false);
    setSshLoginCode("");
    setError("");
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      if (loginMode === "email") {
        if (!loginOtpRequestId) {
          const response = await fetch("/api/auth/email-otp/request", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifier: email.trim() })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || "Không gửi được mã đăng nhập.");
          setLoginOtpRequestId(data.request_id || "");
          setNotice("Đã gửi mã đăng nhập 12 ký tự đến email tài khoản. Mã có hiệu lực trong 5 phút.");
          return;
        }
        const response = await fetch("/api/auth/email-otp/verify", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request_id: loginOtpRequestId, code: loginOtpCode })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Mã đăng nhập không hợp lệ.");
        const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: data.token_hash, type: "magiclink"
        });
        if (verifyError) throw verifyError;
        const role = String(verified.user?.app_metadata?.role || "");
        if (role !== "admin_sub") {
          await supabase.auth.signOut();
          throw new Error("Email + mã hiện áp dụng cho tài khoản Modder. Server Owner dùng Device ID + SSH Key.");
        }
        setLoginOtpRequestId("");
        setLoginOtpCode("");
      } else if (loginMode === "password") {
        const loginValue = email.trim();
        const loginEmail = loginValue.includes("@") ? loginValue : loginValue.toLowerCase() + "@accounts.mroc.internal";
        const { data: passwordSession, error: authError } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
        if (authError) throw authError;
        const role = String(passwordSession.user?.app_metadata?.role || "");
        if (role !== "admin_sub") {
          await supabase.auth.signOut();
          throw new Error("Tài khoản quản trị phải đăng nhập bằng Device ID và SSH Public Key từ Termux.");
        }
      } else if (!deviceRequestId) {
        const response = await fetch("/api/auth/device/request", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: deviceRole, username: deviceUsername.trim(), email: deviceEmail.trim(), device_id: deviceId.trim(), device_label: "MR0C Web" })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Không gửi được mã xác minh thiết bị.");
        setDeviceRequestId(data.request_id);
        setNotice("Đã gửi mã xác minh đến Gmail đã đăng ký. Mã có hiệu lực trong 5 phút.");
        return;
      } else {
        const response = await fetch("/api/auth/device/verify", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ request_id: deviceRequestId === "external" ? undefined : deviceRequestId, code: deviceCode, device_id: deviceId, email: deviceEmail, role: deviceRole, username: deviceUsername, ssh_public_key: sshPublicKey })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Xác minh Device ID và SSH Key thất bại.");
        setSshLoginPending(true);
        const { error: authError } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: "magiclink" });
        if (authError) { await supabase.auth.signOut(); setSshLoginPending(false); throw authError; }
        const { data: { session: verifiedSession }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !verifiedSession?.access_token) {
          await supabase.auth.signOut(); setSshLoginPending(false);
          throw new Error("Không tạo được phiên Supabase sau khi xác minh.");
        }
        const completeResponse = await fetch("/api/auth/ssh/complete", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ grant_token: data.grant_token, access_token: verifiedSession.access_token })
        });
        const completeData = await completeResponse.json().catch(() => ({}));
        if (!completeResponse.ok) {
          await supabase.auth.signOut(); setSshLoginPending(false);
          throw new Error(completeData.error || "Không kích hoạt được phiên thiết bị.");
        }
        setSshLoginPending(false);
        const monitorToken = typeof data.monitor_token === "string" ? data.monitor_token : completeData.monitor_token;
        if (typeof monitorToken === "string") {
          try {
            await navigator.clipboard.writeText(monitorToken);
            setNotice("Đăng nhập thành công. Mã giám sát đã được sao chép; hãy dán vào Termux để theo dõi phiên.");
          } catch {
            window.prompt("Sao chép mã giám sát này vào Termux:", monitorToken);
            setNotice("Đăng nhập thành công. Hãy lưu mã giám sát vào Termux để phiên được theo dõi.");
          }
        }
        setDeviceCode(""); setDeviceRequestId("");
      }
    } catch (err) {
      setSshLoginPending(false);
      setError(err instanceof Error ? err.message : "Đăng nhập thất bại.");
    } finally { setBusy(false); }
  }

  async function requestPasswordReset() {
    setError(""); setNotice("");
    const target = email.trim().toLowerCase();
    if (!target.includes("@") || target.endsWith("@accounts.mroc.internal")) { setError("Nhập email thật của tài khoản Owner để nhận liên kết khôi phục."); return; }
    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(target, { redirectTo: window.location.origin + "/reset-password" });
    setBusy(false);
    if (resetError) setError(resetError.message);
    else setNotice("Đã gửi yêu cầu. Hãy kiểm tra email Owner và thư mục Spam.");
  }

  async function logout() {
    await fetch("/api/auth/signout", { method: "POST" });
    await supabase.auth.signOut();
    setKeys([]);
    setProducts([]);
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_ids: selectedProducts,
        key_label: newKeyLabel,
        device_limit: Number(deviceLimit),
        permanent,
        days: permanent ? 0 : Number(days),
        hours: permanent ? 0 : Number(hours),
        minutes: permanent ? 0 : Number(minutes),
        seconds: permanent ? 0 : Number(seconds),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || "Tạo Key thất bại.", true);
    } else {
      flash("Đã tạo Key: " + data.key.key);
      setShowCreate(false);
      setSelectedProducts([]);
      setDays("30");
      setHours("0");
      setMinutes("0");
      setSeconds("0");
      setPermanent(false);
      setDeviceLimit("1");
      setNewKeyLabel("NORMAL");
      await loadKeys();
    }
    setBusy(false);
  }

  async function createGiveaway(e: React.FormEvent) {
    e.preventDefault();
    if (!giveawayProduct) { flash("Hãy chọn sản phẩm áp dụng.", true); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key_type: "giveaway",
          product_ids: [giveawayProduct],
          quantity: Number(giveawayQuantity),
          device_limit: Number(giveawayDeviceLimit),
          permanent: giveawayPermanent,
          days: giveawayPermanent ? 0 : Number(giveawayDays),
          hours: giveawayPermanent ? 0 : Number(giveawayHours),
          minutes: giveawayPermanent ? 0 : Number(giveawayMinutes),
          seconds: giveawayPermanent ? 0 : Number(giveawaySeconds),
        }),
      });
      const data = await res.json();
      if (!res.ok) { flash(data.error || "Tạo Keygive thất bại.", true); return; }
      const count = (data.keys || []).length;
      flash("Đã tạo " + count + " Keygive.");
      setGiveawayQuantity("1");
      await loadGiveawayKeys();
      await loadKeys();
    } catch {
      flash("Lỗi mạng khi tạo Keygive.", true);
    } finally {
      setBusy(false);
    }
  }

  async function setKeyLabel(item: LicenseKey, keyLabel: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-label", id: item.id, key_label: keyLabel }),
      });
      const data = await res.json();
      if (!res.ok) { flash(data.error || "Không đổi được nhãn Key.", true); return; }
      flash("Đã cập nhật nhãn Key.");
      await loadKeys();
    } catch {
      flash("Lỗi mạng khi cập nhật nhãn.", true);
    } finally {
      setBusy(false);
    }
  }

  async function transferKey(item: LicenseKey) {
    const target = transferTargets[item.id];
    if (!target) { flash("Hãy chọn sản phẩm đích.", true); return; }
    if (!confirm("Chuyển Key " + item.key + " sang sản phẩm đã chọn?")) return;
    setBusy(true);
    try {
      const res = await fetch("/api/keys/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ license_id: item.id, target_product_id: target }),
      });
      const data = await res.json();
      if (!res.ok) { flash(data.error || "Chuyển sản phẩm thất bại.", true); return; }
      flash(data.message || "Đã chuyển sản phẩm.");
      setTransferTargets((v) => ({ ...v, [item.id]: "" }));
      await loadKeys();
    } catch {
      flash("Lỗi mạng khi chuyển sản phẩm.", true);
    } finally {
      setBusy(false);
    }
  }

  async function toggleKey(item: LicenseKey) {
    setBusy(true);
    const res = await fetch("/api/keys", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: item.id,
        status: item.status === "active" ? "revoked" : "active",
      }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash(item.status === "active" ? "Đã khóa Key." : "Đã mở khóa Key.");
      await loadKeys();
      if (item.key_type === "giveaway") await loadGiveawayKeys();
    }
    setBusy(false);
  }

  async function removeKey(item: LicenseKey) {
    if (!confirm("Xóa vĩnh viễn Key " + item.key + "?")) return;
    setBusy(true);
    const res = await fetch("/api/keys?id=" + encodeURIComponent(item.id), {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã xóa Key.");
      await loadKeys();
    }
    setBusy(false);
  }

  function toggleSelectKey(id: string) {
    setSelectedKeyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllKeys() {
    setSelectedKeyIds((prev) => {
      if (keys.length > 0 && keys.every((k) => prev.has(k.id))) {
        return new Set();
      }
      return new Set(keys.map((k) => k.id));
    });
  }

  async function removeSelectedKeys() {
    if (!selectedKeyIds.size) return;
    if (
      !confirm(
        `Xóa vĩnh viễn ${selectedKeyIds.size} Key đã chọn? Hành động này không thể hoàn tác.`
      )
    )
      return;
    setBusy(true);
    const ids = Array.from(selectedKeyIds);
    const res = await fetch("/api/keys/bulk", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || "Xóa hàng loạt thất bại.", true);
    } else {
      flash(
        `Đã xóa ${data.success_count} Key` +
          (data.failed_count ? `, ${data.failed_count} key không tìm thấy.` : ".")
      );
      setSelectedKeyIds(new Set());
      await loadKeys();
    }
    setBusy(false);
  }

  async function copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      flash("Đã sao chép Key.");
    } catch {
      flash("Không sao chép được.", true);
    }
  }

  async function submitRenew(e: React.FormEvent) {
    e.preventDefault();
    if (!renewKey) return;
    setBusy(true);
    const res = await fetch("/api/keys/" + renewKey.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "renew",
        permanent: rPermanent,
        days: rPermanent ? 0 : Number(rDays),
        hours: rPermanent ? 0 : Number(rHours),
        minutes: rPermanent ? 0 : Number(rMinutes),
        seconds: rPermanent ? 0 : Number(rSeconds),
      }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã gia hạn Key.");
      setRenewKey(null);
      await loadKeys();
    }
    setBusy(false);
  }

  async function submitLimit(e: React.FormEvent) {
    e.preventDefault();
    if (!editLimitKey) return;
    setBusy(true);
    const res = await fetch("/api/keys/" + editLimitKey.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_limit: Number(newLimit) }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã cập nhật giới hạn thiết bị.");
      setEditLimitKey(null);
      await loadKeys();
    }
    setBusy(false);
  }

  async function openDetail(item: LicenseKey) {
    setBusy(true);
    const res = await fetch("/api/keys/" + item.id);
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else setDetailKey(data.key);
    setBusy(false);
  }

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: prodName,
        product_id: prodId || undefined,
        description: prodDescription || undefined,
        current_version: prodVersion || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã thêm sản phẩm: " + data.product.name);
      setShowProductForm(false);
      setProdName("");
      setProdId("");
      setProdDescription("");
      setProdVersion("");
      await loadProducts();
    }
    setBusy(false);
  }

  async function revokeDevice(d: DeviceRow) {
    const action = d.banned ? "bỏ cấm" : "cấm";
    if (!confirm(`${action === "cấm" ? "Cấm" : "Bỏ cấm"} thiết bị ${d.device_id} trên TOÀN BỘ sản phẩm và License?`)) return;
    setBusy(true);
    const res = await fetch("/api/devices/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.id }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash(data.banned ? "Đã cấm thiết bị trên toàn hệ thống." : "Đã bỏ cấm thiết bị trên toàn hệ thống.");
      await loadDevices();
    }
    setBusy(false);
  }

  function toggleBulkProduct(pid: string) {
    setBulkProducts((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  }

  async function submitBulk(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBulkResult(null);
    const res = await fetch("/api/licenses/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quantity: Number(bulkQuantity),
        product_ids: bulkProducts,
        device_limit: Number(bulkDeviceLimit),
        notes: bulkNotes || undefined,
        status: bulkStatus,
        permanent: bulkPermanent,
        days: bulkPermanent ? 0 : Number(bulkDays),
        hours: bulkPermanent ? 0 : Number(bulkHours),
        minutes: bulkPermanent ? 0 : Number(bulkMinutes),
        seconds: bulkPermanent ? 0 : Number(bulkSeconds),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash(data.error || "Tạo Key hàng loạt thất bại.", true);
    } else {
      setBulkResult(data);
      flash(`Đã tạo ${data.success_count} Key (thất bại: ${data.failed_count}).`);
      await loadKeys();
    }
    setBusy(false);
  }

  function exportBulkCSV() {
    if (!bulkResult || !bulkResult.keys.length) return;
    const header = "key,device_limit,duration,status\n";
    const durationText = bulkResult.is_permanent
      ? "forever"
      : String(bulkResult.duration_seconds ?? "");
    const rows = bulkResult.keys
      .map((k) => `${k},${bulkResult.device_limit},${durationText},${bulkResult.status}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "MR0C-BULK-LICENSES.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function copyAllBulkKeys() {
    if (!bulkResult || !bulkResult.keys.length) return;
    try {
      await navigator.clipboard.writeText(bulkResult.keys.join("\n"));
      flash("Đã sao chép toàn bộ Key.");
    } catch {
      flash("Không sao chép được.", true);
    }
  }

  async function toggleProduct(p: Product) {
    setBusy(true);
    const res = await fetch("/api/products/" + p.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !p.is_active }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash(p.is_active ? "Đã vô hiệu hóa sản phẩm." : "Đã kích hoạt sản phẩm.");
      await loadProducts();
    }
    setBusy(false);
  }

  async function renameProduct(p: Product) {
    const name = prompt("Tên hiển thị mới:", p.name);
    if (name === null || !name.trim()) return;
    setBusy(true);
    const res = await fetch("/api/products/" + p.id, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã đổi tên sản phẩm.");
      await loadProducts();
    }
    setBusy(false);
  }

  async function deleteProduct(p: Product) {
    if (!confirm(`Xóa sản phẩm "${p.name}" (${p.product_id})?`)) return;
    setBusy(true);
    const res = await fetch("/api/products/" + p.id, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) flash(data.error, true);
    else {
      flash("Đã xóa sản phẩm.");
      await loadProducts();
    }
    setBusy(false);
  }

  async function downloadGuide() {
    setBusy(true);
    try {
      const res = await fetch("/api/guide");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        flash(data.error || "Tải hướng dẫn thất bại.", true);
        setBusy(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "AI_LICENSE_INTEGRATION.txt";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("Đã tải AI_LICENSE_INTEGRATION.txt");
    } catch {
      flash("Tải hướng dẫn thất bại.", true);
    }
    setBusy(false);
  }

  async function downloadKeyMenuPrompt() {
    try {
      const res = await fetch("/AI_KEY_MENU_INTEGRATION.txt");
      if (!res.ok) throw new Error("Prompt file not found");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "AI_KEY_MENU_INTEGRATION.txt";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("Đã tải AI_KEY_MENU_INTEGRATION.txt");
    } catch {
      flash("Tải Prompt nhập Key thất bại.", true);
    }
  }

  function downloadProductIntegrationPrompt() {
    try {
      const blob = new Blob([PRODUCT_INTEGRATION_PROMPT], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = PRODUCT_INTEGRATION_PROMPT_FILENAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash("Đã tải " + PRODUCT_INTEGRATION_PROMPT_FILENAME);
    } catch {
      flash("Tải Integration Prompt thất bại.", true);
    }
  }

  function toggleSelectProduct(pid: string) {
    setSelectedProducts((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  }

  function navTo(t: Tab) {
    if (t === "admin" || t === "workspace" || t === "owners" || t === "plugins" || t === "database") { if (!isOwner) return; }
    if (t === "ecosystem" && !access) return;
    if ((t === "modders" || t === "subadmins") && !canManageModders) return;
    if (t === "internal" && !hasPermission("chat.use")) return;
    if (t === "support" && !hasPermission("support.manage")) return;
    if (t === "news" && !isOwner && !hasPermission("news.manage")) return;
    const needed: Partial<Record<Tab,string>> = { keys:"keys.view", products:"products.view", bulk:"keys.manage", devices:"devices.view", shortlinks:"shortlinks.view", getkey:"getkey.view", guide:"keys.view" };
    if (needed[t] && !hasPermission(needed[t]!)) return;
    if (t === "workspace") {
      setManagementTab("workspace");
      setTab("admin");
    } else {
      setTab(t);
    }
    setSidebarOpen(false);
  }

  const activeKeys = keys.filter((k) => k.status === "active").length;
  const pendingKeys = keys.filter((k) => !k.activated_at).length;
  const totalDevices = keys.reduce((a, k) => a + (k.devices_used ?? 0), 0);

  if (loading) {
    return (
      <main className="center">
        <div className="loader" />
        Đang tải...
      </main>
    );
  }

  if (session && ownerSshStep) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <div className="brand-icon"><KeyRound /></div>
          <p className="eyebrow">MR0C SECURITY</p>
          <h1>Xác thực SSH · Thiết bị quản trị</h1>
          <p className="muted">Email OTP chỉ xác minh hộp thư. Mở Termux trên thiết bị đã đăng ký, hoàn tất xác minh SSH rồi nhập mã đăng nhập 8 số tại đây.</p>
          <form className="stack" onSubmit={completeOwnerSsh}>
            <input inputMode="numeric" maxLength={8} value={sshLoginCode} onChange={(e) => setSshLoginCode(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="00000000" autoComplete="one-time-code" required />
            {error && <div style={{ color: "#fca5a5" }}>{error}</div>}
            {notice && <div>{notice}</div>}
            <button type="submit" className="primary" disabled={busy || sshLoginCode.length !== 8}>{busy ? "Đang xác minh..." : "Xác minh SSH"}</button>
            <button type="button" className="plain" onClick={cancelOwnerSsh}>Hủy và đăng xuất</button>
          </form>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <div className="brand-icon"><KeyRound /></div>
          <p className="eyebrow">MR0C SECURITY</p>
          <h1>License Manager</h1>
          <p className="muted">Server Owner xác minh Device ID + SSH Key. Modder có thể đăng nhập bằng email và mã 12 ký tự hoặc mật khẩu.</p>
          <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap"}}>
            <button type="button" className={loginMode==="device"?"primary":"plain"} onClick={()=>{setLoginMode("device");setError("");setNotice("");}}>Device ID + SSH Key</button>
            <button type="button" className={loginMode==="email"?"primary":"plain"} onClick={()=>{setLoginMode("email");setLoginOtpRequestId("");setLoginOtpCode("");setError("");setNotice("");}}>Modder · Email + mã</button>
            <button type="button" className={loginMode==="password"?"primary":"plain"} onClick={()=>{setLoginMode("password");setError("");setNotice("");}}>Modder · Mật khẩu</button>
          </div>
          <p className="muted" style={{fontSize:13,marginTop:-4,marginBottom:12}}>Quên mật khẩu? <a href="/reset-key" target="_blank" rel="noopener">Gửi yêu cầu khôi phục</a></p>
          {loginMode === "device" && <div className="stack" style={{marginBottom:14}}>
            <button type="button" className="plain" disabled={busy} onClick={async()=>{
              setBusy(true);setError("");setNotice("");
              try {
                const res=await fetch("/api/auth/device/enrollment",{method:"POST"});
                const data=await res.json();
                if(!res.ok)throw new Error(data.error||"Không tạo được mã thiết bị.");
                setIssuedDeviceCode(data.device_code);setDeviceId(data.device_code);
                setDeviceRequestId("");setDeviceCode("");
                setNotice("Đã tạo mã thiết bị. Gửi mã này cho Server Owner để duyệt.");
              } catch(err) {setError(err instanceof Error?err.message:"Không tạo được mã thiết bị.");}
              finally {setBusy(false);}
            }}>Lấy Device ID mới</button>
            {issuedDeviceCode && <div className="stack">
              <code style={{overflowWrap:"anywhere",padding:10,border:"1px solid var(--line)",borderRadius:8}}>{issuedDeviceCode}</code>
              <button type="button" className="plain" onClick={()=>{void navigator.clipboard.writeText(issuedDeviceCode);setNotice("Đã sao chép Device ID.");}}>Sao chép Device ID</button>
            </div>}
          </div>}
          <form onSubmit={login} className="stack">
            {loginMode === "device" ? <>
              <label>Loại tài khoản
                <select value={deviceRole} onChange={e=>{setDeviceRole(e.target.value as "server"|"owner");setDeviceRequestId("");setDeviceCode("");}}>
                  <option value="server">Server Owner</option>
                  <option value="owner">Owner</option>
                </select>
              </label>
              {deviceRole === "owner" && <label>Username Owner
                <input type="text" value={deviceUsername} onChange={e=>{setDeviceUsername(e.target.value);setDeviceRequestId("");}} placeholder="owner_01" autoComplete="username" required/>
              </label>}
              <label>Gmail đã đăng ký
                <input type="email" value={deviceEmail} onChange={e=>{setDeviceEmail(e.target.value);setDeviceRequestId("");}} placeholder="name@gmail.com" autoComplete="email" required/>
              </label>
              <label>Device ID được cấp
                <input value={deviceId} onChange={e=>{setDeviceId(e.target.value.trim().toUpperCase());setDeviceRequestId("");}} placeholder="MR0C-..." autoComplete="off" required/>
              </label>
              <label>SSH Public Key Ed25519 (Termux → Public Key Viewer)
                <textarea value={sshPublicKey} onChange={e=>setSshPublicKey(e.target.value)} placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA..." rows={3} required/>
              </label>
              <p className="tiny muted">{deviceRole==="server"?"Server Owner dùng Device ID được cấp; Gmail phải trùng Gmail Server Owner.":"Owner cần gửi Device ID cho Server Owner duyệt trước."} Public Key phải là khóa Ed25519 lấy từ Termux.</p>
              {!deviceRequestId && <button type="button" className="plain" disabled={busy||!deviceId.trim()} onClick={()=>{setDeviceRequestId("external");setNotice("Nhập mã xác minh đã được gửi từ Termux đến Gmail.");setError("");}}>Tôi đã gửi yêu cầu từ Termux</button>}
              {deviceRequestId && <>
                <label>Mã xác minh 12 ký tự
                  <input type="text" autoComplete="one-time-code" maxLength={12} value={deviceCode} onChange={e=>setDeviceCode(e.target.value.slice(0,12))} placeholder="Mã trong email" required/>
                </label>
                <button type="button" className="plain" disabled={busy} onClick={()=>{setDeviceRequestId("");setDeviceCode("");setNotice("");}}>Gửi mã mới</button>
              </>}
              <p className="tiny muted">Device ID, Gmail và SSH Public Key phải khớp yêu cầu đăng nhập. Thiết bị hoặc khóa bị thu hồi sẽ bị từ chối.</p>
            </> : loginMode === "email" ? <>
              <label>Email hoặc Username Modder
                <input type="text" value={email} onChange={e=>{setEmail(e.target.value);setLoginOtpRequestId("");setLoginOtpCode("");}} placeholder="email hoặc username" autoComplete="username" required/>
              </label>
              {loginOtpRequestId && <>
                <label>Mã đăng nhập 12 ký tự
                  <input type="text" value={loginOtpCode} onChange={e=>setLoginOtpCode(e.target.value.slice(0,12))} maxLength={12} autoComplete="one-time-code" placeholder="Nhập mã trong email" required/>
                </label>
                <button type="button" className="plain" disabled={busy} onClick={()=>{setLoginOtpRequestId("");setLoginOtpCode("");setNotice("");}}>Yêu cầu mã mới</button>
              </>}
            </> : <>
              <label>Email hoặc Username Modder
                <input type="text" value={email} onChange={e=>setEmail(e.target.value)} placeholder="username" autoComplete="username" required/>
              </label>
              <label>Mật khẩu
                <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" required/>
              </label>
            </>}
            {error && <p className="error">{error}</p>}
            <button className="primary full" disabled={busy || (loginMode==="device" && !!deviceRequestId && deviceCode.length!==12) || (loginMode==="email" && !!loginOtpRequestId && loginOtpCode.length!==12)}>
              {busy?"Đang xác thực...":loginMode==="device"?(deviceRequestId?"Xác minh Device ID + SSH Key":"Gửi mã xác minh Gmail"):loginMode==="email"?(loginOtpRequestId?"Xác minh mã đăng nhập":"Gửi mã đăng nhập 12 ký tự"):"Đăng nhập Modder"}
            </button>
          </form>
          <a href="/support" className="plain full" style={{textAlign:"center",textDecoration:"none"}}>Trung tâm hỗ trợ người dùng</a>
          {notice && <p className="success">{notice}</p>}
          <p className="tiny muted">Chỉ tài khoản Supabase được cấp vai trò và quyền MR0C mới truy cập được.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <button
        className="mobile-toggle"
        type="button"
        onClick={() => setSidebarOpen((v) => !v)}
        aria-label="Menu"
      >
        {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
      </button>
      {sidebarOpen && (
        <div className="backdrop" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={"sidebar" + (sidebarOpen ? " open" : "")}>
        <div className="brand">
          <div className="brand-icon small">
            <KeyRound />
          </div>
          <div>
            <b>MR0C</b>
            <span>QUẢN LÝ GIẤY PHÉP</span>
          </div>
        </div>

        <div className="side-label">KHÔNG GIAN LÀM VIỆC</div>
        {access && <button type="button" className={"nav" + (tab === "ecosystem" ? " active" : "")} onClick={() => navTo("ecosystem")}><Sparkles size={17} /> MR0C Ecosystem</button>}
        {hasPermission("keys.view") && (
        <button
          type="button"
          className={"nav" + (tab === "overview" || tab === "keys" ? " active" : "")}
          onClick={() => navTo("keys")}
        >
          <Layers3 size={17} /> Danh sách Key
        </button>
        )}
        {hasPermission("products.view") && (
        <button
          type="button"
          className={"nav" + (tab === "products" ? " active" : "")}
          onClick={() => navTo("products")}
        >
          <Package size={17} /> Sản phẩm
        </button>
        )}
        {hasPermission("keys.manage") && (
        <button
          type="button"
          className={"nav" + (tab === "bulk" ? " active" : "")}
          onClick={() => navTo("bulk")}
        >
          <Layers3 size={17} /> Tạo Key hàng loạt
        </button>
        )}
        {hasPermission("devices.view") && (
        <button
          type="button"
          className={"nav" + (tab === "devices" ? " active" : "")}
          onClick={() => navTo("devices")}
        >
          <Smartphone size={17} /> Quản lý thiết bị
        </button>
        )}
        {hasPermission("shortlinks.view") && (
        <button
          type="button"
          className={"nav" + (tab === "shortlinks" ? " active" : "")}
          onClick={() => navTo("shortlinks")}
        >
          <Link2 size={17} /> Quản lý liên kết rút gọn
        </button>
        )}
        {hasPermission("getkey.view") && (
        <button
          type="button"
          className={"nav" + (tab === "getkey" ? " active" : "")}
          onClick={() => navTo("getkey")}
        >
          <Link2 size={17} /> Quản lí link getkey
        </button>
        )}
        {isOwner && (
        <button
          type="button"
          className={"nav" + (tab === "getkey-custom" ? " active" : "")}
          onClick={() => navTo("getkey-custom")}
        >
          <ShieldCheck size={17} /> Getkey Custom
        </button>
        )}
        {isOwner && (
        <button
          type="button"
          className={"nav" + (tab === "expansion" ? " active" : "")}
          onClick={() => navTo("expansion")}
        >
          <Sparkles size={17} /> Expansion Center
        </button>
        )}
        {access && (
        <button
          type="button"
          className={"nav" + (tab === "featureSuite" ? " active" : "")}
          onClick={() => navTo("featureSuite")}
        >
          <Sparkles size={17} /> Feature Suite
        </button>
        )}
        {access && <a className="nav" href="/ai" style={{ textDecoration: "none" }}><Sparkles size={17} /> MR0C AI Workspace</a>}
        {isOwner && <a className="nav" href="/super-owner/ai-control" style={{ textDecoration: "none" }}><ShieldCheck size={17} /> AI Control Center</a>}
        {isOwner && (
        <button
          type="button"
          className={"nav" + (tab === "platform" ? " active" : "")}
          onClick={() => navTo("platform")}
        >
          <Layers3 size={17} /> Platform Studio
        </button>
        )}
        {isOwner && (
          <a className="nav" href="/reset-key-settings" style={{ textDecoration: "none" }}>
            <KeyRound size={17} /> Cấu hình email Reset Key
          </a>
        )}
        {isOwner && (
        <button
          type="button"
          className={"nav" + (tab === "admin" ? " active" : "")}
          onClick={() => navTo("admin")}
        >
          <ShieldCheck size={17} /> Quản lý
        </button>
        )}
        {hasPermission("keys.view") && (
        <button
          type="button"
          className={"nav" + (tab === "guide" ? " active" : "")}
          onClick={() => navTo("guide")}
        >
          <BookOpen size={17} /> Hướng dẫn tích hợp
        </button>
        )}

        {(isOwner || hasPermission("news.manage")) && (
          <button type="button" className={"nav" + (tab === "news" ? " active" : "")} onClick={() => navTo("news")}>
            <Newspaper size={17} /> Bảng tin MR0C
          </button>
        )}
        {hasPermission("chat.use") && (
          <button type="button" className={"nav" + (tab === "internal" ? " active" : "")} onClick={() => navTo("internal")}>
            <Users size={17} /> Nhóm nội bộ
          </button>
        )}
        {hasPermission("support.manage") && (
          <button type="button" className={"nav" + (tab === "support" ? " active" : "")} onClick={() => navTo("support")}>
            <Users size={17} /> Ticket Support
          </button>
        )}
        <a className="nav" href="/support" style={{textDecoration:"none"}}><Users size={17}/> Web hỗ trợ công khai</a>
        {isOwner && <button type="button" className={"nav" + (tab === "owners" ? " active" : "")} onClick={() => navTo("owners")}><ShieldCheck size={17} /> Quản lý Owner</button>}
        {canManageModders && <button type="button" className={"nav" + (tab === "modders" ? " active" : "")} onClick={() => navTo("modders")}><Users size={17} /> Quản lý Modder</button>}
        <div className="side-bottom">
          <div className="secure">
            <ShieldCheck size={18} />
            <span>
              Admin secured
              <br />
              <small>Protected session</small>
            </span>
          </div>
          <button className="logout" type="button" onClick={logout}>
            <LogOut size={17} /> Đăng xuất
          </button>
        </div>
      </aside>

      <GlobalCommandPalette onNavigate={navTo} />
      {access && hasPermission("chat.use") && <InternalMessageToast onOpen={() => navTo("internal")} />}
      <section className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">
              {tab === "platform"
                ? "MR0C / PLATFORM STUDIO"
                : tab === "expansion"
                ? "MR0C / EXPANSION CENTER"
                : tab === "plugins"
                ? "MR0C / PLUGIN MARKETPLACE"
                : tab === "database"
                ? "MR0C / DATABASE EXPLORER"
                : tab === "governance"
                ? "MR0C / GOVERNANCE CENTER"
                : tab === "ecosystem"
                ? "MR0C / CREATIVE ECOSYSTEM"
                : tab === "news"
                ? "MR0C COMMUNITY / BẢNG TIN"
                : tab === "workspace"
                ? "MR0C / WORKSPACE"
                : tab === "featureSuite"
                ? "MR0C / FEATURE SUITE"
                : tab === "owners"
                ? "QUẢN TRỊ / OWNER"
                : tab === "modders"
                ? "QUẢN TRỊ / MODDER"
                : tab === "support"
                ? "HỖ TRỢ / QUẢN LÝ TICKET"
                : tab === "internal"
                ? "NHÓM NỘI BỘ / CHAT RIÊNG"
                : tab === "subadmins"
                ? "QUẢN TRỊ / QUẢN LÝ CẤP DƯỚI"
                : tab === "admin"
                ? "QUẢN LÝ / TRUNG TÂM ĐIỀU KHIỂN"
                : tab === "getkey-custom"
                ? "GETKEY / CẤU HÌNH TÙY CHỈNH"
                : tab === "getkey"
                ? "GETKEY / KHO LIÊN KẾT"
                : tab === "shortlinks"
                ? "LIÊN KẾT / KHO DỮ LIỆU"
                : tab === "products"
                ? "DANH MỤC / SẢN PHẨM"
                : tab === "bulk"
                  ? "KEY / TẠO HÀNG LOẠT"
                  : tab === "devices"
                    ? "THIẾT BỊ / QUẢN LÝ"
                    : tab === "guide"
                      ? "TÀI LIỆU / TÍCH HỢP"
                      : "TỔNG QUAN / KEY"}
            </p>
            <h1>
              {tab === "platform"
                ? "Developer, Content & Data Studio"
                : tab === "expansion"
                ? "Business & Operations Studio"
                : tab === "plugins"
                ? "Plugin Marketplace"
                : tab === "database"
                ? "Database Explorer"
                : tab === "governance"
                ? "Security & Operations Center"
                : tab === "ecosystem"
                ? "MR0C Creative Ecosystem"
                : tab === "news"
                ? "Bảng tin MR0C"
                : tab === "workspace"
                ? "Không gian làm việc"
                : tab === "featureSuite"
                ? "Bộ tính năng mở rộng"
                : tab === "owners"
                ? "Quản lý Owner"
                : tab === "modders"
                ? "Quản lý Modder"
                : tab === "overview"
                ? "Tổng quan hệ thống"
                : tab === "support"
                ? "Ticket Support"
                : tab === "internal"
                ? "Nhóm nội bộ"
                : tab === "subadmins"
                ? "Quản lý cấp dưới"
                : tab === "admin"
                ? "Quản lý"
                : tab === "getkey-custom"
                ? "Getkey Custom"
                : tab === "getkey"
                ? "Quản lí link getkey"
                : tab === "shortlinks"
                ? "Quản lý liên kết rút gọn"
                : tab === "products"
                ? "Quản lý sản phẩm"
                : tab === "bulk"
                  ? "Tạo Key hàng loạt"
                  : tab === "devices"
                    ? "Quản lý thiết bị"
                    : tab === "guide"
                      ? "Hướng dẫn tích hợp"
                      : "Quản lý Key"}
            </h1>
            <p className="page-description">{({
              overview: "Tổng quan nhanh về tình trạng Key, sản phẩm và hoạt động gần đây.",
              keys: "Tìm, lọc, tạo và quản lý trạng thái Key trong một nơi.",
              products: "Quản lý danh mục sản phẩm, cấu hình và trạng thái hoạt động.",
              bulk: "Tạo nhiều Key theo cùng cấu hình; kiểm tra dữ liệu trước khi cấp.",
              shortlinks: "Theo dõi kho liên kết rút gọn và trạng thái gắn với Key.",
              getkey: "Quản lý nguồn link GetKey, phân loại theo sản phẩm và theo dõi tồn kho.",
              devices: "Xem thiết bị đã liên kết với Key và quản lý quyền truy cập thiết bị.",
              expansion: "Công cụ vận hành, khách hàng, gói dịch vụ và dữ liệu kinh doanh.",
              featureSuite: "Quản lý các nhóm tính năng mở rộng của MR0C.",
              workspace: "Không gian làm việc riêng cho bảng công việc, checklist, thông báo và tài nguyên.",
              platform: "Quản lý tài nguyên developer, tích hợp, dữ liệu và nội dung.",
              admin: "Trung tâm cấu hình, vận hành và kiểm soát hệ thống MR0C.",
              guide: "Tài liệu hướng dẫn tích hợp và sử dụng các chức năng MR0C.",
              ecosystem: "Điểm truy cập các module và công cụ trong hệ sinh thái MR0C.",
              news: "Đăng tải và theo dõi thông báo, cập nhật và sự kiện.",
              support: "Tiếp nhận, phân công và xử lý yêu cầu hỗ trợ.",
              internal: "Trao đổi và phối hợp công việc trong nhóm nội bộ.",
              owners: "Quản lý tài khoản Owner, trạng thái và phạm vi quyền được ủy quyền.",
              plugins: "Duyệt, cài đặt và quản lý các tiện ích mở rộng được hỗ trợ.",
              database: "Xem cấu trúc bảng và thông tin schema ở chế độ kiểm tra.",
              modders: "Quản lý tài khoản Modder, trạng thái và quyền truy cập liên quan.",
              subadmins: "Quản lý tài khoản quản trị cấp dưới và quyền truy cập."
            } as Record<string, string>)[tab] || "Khu vực quản lý và cấu hình hệ thống."}</p>
          </div>
          <div className="admin-pill">
            <span className="dot" /> Admin
          </div>
        </header>

        <div className="content">
          {(error || notice) && (
            <div className={"alert " + (error ? "error" : "success")}>
              {error || notice}
            </div>
          )}



          {/* ---------- KEYS / OVERVIEW ---------- */}
          {(tab === "keys" || tab === "overview") && (
            <>
              <div className="stats">
                <div className="stat">
                  <div className="stat-icon">
                    <KeyRound size={18} />
                  </div>
                  <span>Tổng số Key</span>
                  <strong>{keys.length}</strong>
                  <small>Tất cả license</small>
                </div>
                <div className="stat">
                  <div className="stat-icon green">
                    <CheckCircle2 size={18} />
                  </div>
                  <span>Đang hoạt động</span>
                  <strong>{activeKeys}</strong>
                  <small>Key chưa bị khóa</small>
                </div>
                <div className="stat">
                  <div className="stat-icon orange">
                    <Clock3 size={18} />
                  </div>
                  <span>Chưa kích hoạt</span>
                  <strong>{pendingKeys}</strong>
                  <small>Chưa tính thời hạn</small>
                </div>
                <div className="stat">
                  <div className="stat-icon purple">
                    <Smartphone size={18} />
                  </div>
                  <span>Thiết bị đã dùng</span>
                  <strong>{totalDevices}</strong>
                  <small>Đã đăng ký</small>
                </div>
              </div>

              <div className="toolbar">
                <div>
                  <h2>Danh sách Key</h2>
                  <p className="muted">
                    Tạo và kiểm soát quyền sử dụng theo từng sản phẩm.
                  </p>
                </div>
                {hasPermission("keys.manage") && (<button
                  className="primary"
                  type="button"
                  onClick={() => setShowCreate(!showCreate)}
                >
                  <Plus size={17} /> Tạo Key mới
                </button>)}
              </div>

              {showCreate && (
                <form className="create-panel" onSubmit={createKey}>
                  <div className="panel-head">
                    <h3>Tạo Key</h3>
                    <button
                      type="button"
                      className="plain"
                      onClick={() => setShowCreate(false)}
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="field" style={{ marginBottom: 14 }}>
                    <label>Sản phẩm được cấp quyền (chọn nhiều)</label>
                    <div className="check-list">
                      {products.filter((p) => p.is_active).length === 0 && (
                        <span className="muted">
                          Chưa có sản phẩm active. Hãy thêm ở tab Sản phẩm.
                        </span>
                      )}
                      {products
                        .filter((p) => p.is_active)
                        .map((p) => (
                          <label
                            key={p.product_id}
                            className={
                              "check-item" +
                              (selectedProducts.includes(p.product_id)
                                ? " active"
                                : "")
                            }
                          >
                            <input
                              type="checkbox"
                              checked={selectedProducts.includes(p.product_id)}
                              onChange={() => toggleSelectProduct(p.product_id)}
                            />
                            {p.name}
                            <code style={{ marginLeft: 4 }}>{p.product_id}</code>
                          </label>
                        ))}
                    </div>
                  </div>

                  <div className="field" style={{ marginBottom: 14 }}>
                    <label>Nhãn Key</label>
                    <select value={newKeyLabel} onChange={(e) => setNewKeyLabel(e.target.value)}>
                      <option value="NORMAL">NORMAL</option>
                      <option value="VIP">VIP</option>
                      <option value="TEST">TEST</option>
                      <option value="BETA">BETA</option>
                      <option value="TRANSFER">TRANSFER · Cho phép chuyển sản phẩm</option>
                    </select>
                  </div>

                  <div className="form-grid">
                    <div className="field">
                      <label>Thời hạn</label>
                      <div className="duration-row">
                        <label>
                          Ngày
                          <input
                            type="number"
                            min={0}
                            value={days}
                            disabled={permanent}
                            onChange={(e) => setDays(e.target.value)}
                          />
                        </label>
                        <label>
                          Giờ
                          <input
                            type="number"
                            min={0}
                            max={23}
                            value={hours}
                            disabled={permanent}
                            onChange={(e) => setHours(e.target.value)}
                          />
                        </label>
                        <label>
                          Phút
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={minutes}
                            disabled={permanent}
                            onChange={(e) => setMinutes(e.target.value)}
                          />
                        </label>
                        <label>
                          Giây
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={seconds}
                            disabled={permanent}
                            onChange={(e) => setSeconds(e.target.value)}
                          />
                        </label>
                      </div>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={permanent}
                          onChange={(e) => setPermanent(e.target.checked)}
                        />
                        Vĩnh viễn (không hết hạn)
                      </label>
                      <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
                        Thời hạn chỉ bắt đầu tính từ lần kích hoạt hợp lệ đầu tiên.
                      </p>
                    </div>

                    <label>
                      Giới hạn thiết bị
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={deviceLimit}
                        onChange={(e) => setDeviceLimit(e.target.value)}
                        required
                      />
                    </label>
                  </div>

                  <div className="form-actions">
                    <button
                      type="button"
                      className="plain"
                      onClick={() => setShowCreate(false)}
                    >
                      Hủy
                    </button>
                    <button className="primary" type="submit" disabled={busy}>
                      {busy ? "Đang tạo..." : "Tạo Key"}
                    </button>
                  </div>
                </form>
              )}

              <div className="filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Tìm kiếm Key..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadKeys()}
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{ width: 160 }}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Active</option>
                  <option value="revoked">Revoked</option>
                </select>
                <select
                  value={productFilter}
                  onChange={(e) => setProductFilter(e.target.value)}
                  style={{ width: 200 }}
                >
                  <option value="all">Tất cả sản phẩm</option>
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => loadKeys()}
                >
                  <RefreshCw size={15} /> Làm mới
                </button>
              </div>

              {selectedKeyIds.size > 0 && (
                <div className="toolbar" style={{ marginBottom: 10 }}>
                  <div>
                    <strong>Đã chọn {selectedKeyIds.size} Key</strong>
                  </div>
                  <div className="actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setSelectedKeyIds(new Set())}
                      disabled={busy}
                    >
                      Bỏ chọn
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={removeSelectedKeys}
                      disabled={busy}
                    >
                      <Trash2 size={15} /> Delete Selected
                    </button>
                  </div>
                </div>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 36 }}>
                        <input
                          type="checkbox"
                          checked={keys.length > 0 && keys.every((k) => selectedKeyIds.has(k.id))}
                          onChange={toggleSelectAllKeys}
                          aria-label="Chọn tất cả"
                        />
                      </th>
                      <th>Key</th>
                      <th>Sản phẩm</th>
                      <th>Trạng thái</th>
                      <th>Thiết bị</th>
                      <th>Thời hạn</th>
                      <th>Kích hoạt</th>
                      <th>Hết hạn</th>
                      <th>Tạo lúc</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.length === 0 && (
                      <tr>
                        <td colSpan={10}>
                          <div className="empty">Chưa có Key nào.</div>
                        </td>
                      </tr>
                    )}
                    {keys.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedKeyIds.has(item.id)}
                            onChange={() => toggleSelectKey(item.id)}
                            aria-label={"Chọn " + item.key}
                          />
                        </td>
                        <td>
                          <span className="mono">{item.key}</span>
                          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 5 }}>
                            <span className={"badge " + (item.key_type === "giveaway" ? "product" : item.key_label === "TRANSFER" ? "pending" : "active")}>{item.key_type === "giveaway" ? "KEYGIVE" : (item.key_label || "NORMAL")}</span>
                            {item.key_type !== "giveaway" && hasPermission("keys.manage") && (
                              <select aria-label={"Nhãn của " + item.key} value={item.key_label || "NORMAL"} disabled={busy} onChange={(e) => void setKeyLabel(item, e.target.value)}>
                                <option value="NORMAL">NORMAL</option><option value="VIP">VIP</option><option value="TEST">TEST</option><option value="BETA">BETA</option><option value="TRANSFER">TRANSFER</option>
                              </select>
                            )}
                          </div>
                        </td>
                        <td>
                          {(item.products ?? []).map((p) => (
                            <span key={p.product_id} className="badge product">
                              {p.name}
                            </span>
                          ))}
                          {!(item.products ?? []).length && (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={
                              "badge " +
                              (item.status === "active" ? "active" : "revoked")
                            }
                          >
                            {item.status === "active" ? "Active" : "Revoked"}
                          </span>
                          {!item.activated_at && item.status === "active" && (
                            <span
                              className="badge pending"
                              style={{ marginLeft: 6 }}
                            >
                              Pending
                            </span>
                          )}
                        </td>
                        <td>
                          {item.devices_used ?? 0} / {item.device_limit}
                        </td>
                        <td>
                          {formatDuration(
                            item.duration_seconds,
                            item.is_permanent
                          )}
                        </td>
                        <td>{fmt(item.activated_at)}</td>
                        <td>
                          {item.is_permanent
                            ? "Vĩnh viễn"
                            : fmt(item.expires_at)}
                        </td>
                        <td>{fmt(item.created_at)}</td>
                        <td>
                          <div className="actions">
                            <button
                              type="button"
                              className="icon-btn"
                              title="Sao chép"
                              onClick={() => copyKey(item.key)}
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Chi tiết thiết bị"
                              onClick={() => openDetail(item)}
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={
                                item.status === "active" ? "Khóa" : "Mở khóa"
                              }
                              disabled={!hasPermission("keys.manage")}
                              onClick={() => toggleKey(item)}
                            >
                              {item.status === "active" ? (
                                <Ban size={14} />
                              ) : (
                                <Power size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Gia hạn"
                              disabled={!hasPermission("keys.manage")}
                              onClick={() => {
                                setRenewKey(item);
                                setRDays("30");
                                setRHours("0");
                                setRMinutes("0");
                                setRSeconds("0");
                                setRPermanent(false);
                              }}
                            >
                              <Clock3 size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Đổi giới hạn thiết bị"
                              disabled={!hasPermission("keys.manage")}
                              onClick={() => {
                                setEditLimitKey(item);
                                setNewLimit(String(item.device_limit));
                              }}
                            >
                              <Smartphone size={14} />
                            </button>
                            {item.key_type !== "giveaway" && item.key_label === "TRANSFER" && hasPermission("keys.manage") && (
                              <>
                                <select aria-label={"Sản phẩm đích cho " + item.key} value={transferTargets[item.id] || ""} onChange={(e) => setTransferTargets((v) => ({ ...v, [item.id]: e.target.value }))} disabled={busy}>
                                  <option value="">Chọn sản phẩm đích</option>
                                  {products.filter((p) => p.is_active && !(item.product_ids || []).includes(p.product_id)).map((p) => <option key={p.product_id} value={p.product_id}>{p.name}</option>)}
                                </select>
                                <button type="button" className="icon-btn" title="Chuyển sản phẩm" disabled={busy || !transferTargets[item.id]} onClick={() => void transferKey(item)}><Package size={14}/></button>
                              </>
                            )}
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Xóa"
                              disabled={!hasPermission("keys.manage")}
                              onClick={() => removeKey(item)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ---------- PRODUCTS ---------- */}
          {tab === "products" && (
            <>
              <div className="toolbar">
                <div>
                  <h2>Sản phẩm</h2>
                  <p className="muted">
                    Mỗi sản phẩm có product_id riêng để tích hợp license.
                  </p>
                </div>
                <div
                  style={{ display: "flex", gap: 10, flexWrap: "wrap" }}
                >
                  <button
                    className="secondary"
                    type="button"
                    onClick={downloadProductIntegrationPrompt}
                    title="Tải prompt tích hợp License dùng chung cho mọi sản phẩm"
                  >
                    <Download size={17} /> DOWNLOAD PRODUCT INTEGRATION PROMPT
                  </button>
                  {isOwner && (<button
                    className="primary"
                    type="button"
                    onClick={() => setShowProductForm(!showProductForm)}
                  >
                    <Plus size={17} /> Thêm sản phẩm
                  </button>)}
                </div>
              </div>

              <div className="filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Tìm theo tên hoặc product_id..."
                    value={productQuery}
                    onChange={(e) => setProductQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadProducts()}
                  />
                </div>
                <select
                  value={productStatusFilter}
                  onChange={(e) => setProductStatusFilter(e.target.value)}
                  style={{ width: 160 }}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Active</option>
                  <option value="disabled">Disabled</option>
                </select>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => loadProducts()}
                >
                  <RefreshCw size={15} /> Làm mới
                </button>
              </div>

              {showProductForm && (
                <form className="create-panel" onSubmit={createProduct}>
                  <div className="panel-head">
                    <h3>Thêm sản phẩm mới</h3>
                    <button
                      type="button"
                      className="plain"
                      onClick={() => setShowProductForm(false)}
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="form-grid">
                    <label>
                      Tên hiển thị
                      <input
                        value={prodName}
                        onChange={(e) => setProdName(e.target.value)}
                        placeholder="Ứng dụng MR0C trên máy tính"
                        required
                      />
                    </label>
                    <label>
                      product_id (để trống sẽ tự tạo)
                      <input
                        value={prodId}
                        onChange={(e) => setProdId(e.target.value)}
                        placeholder="mr0c-desktop"
                      />
                    </label>
                    <label>
                      Phiên bản hiện tại (tùy chọn)
                      <input
                        value={prodVersion}
                        onChange={(e) => setProdVersion(e.target.value)}
                        placeholder="1.0.0"
                      />
                    </label>
                    <label style={{ gridColumn: "1 / -1" }}>
                      Mô tả (tùy chọn)
                      <textarea
                        value={prodDescription}
                        onChange={(e) => setProdDescription(e.target.value)}
                        placeholder="Mô tả ngắn về sản phẩm..."
                        rows={3}
                      />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button className="primary" type="submit" disabled={busy}>
                      {busy ? "Đang lưu..." : "Lưu sản phẩm"}
                    </button>
                  </div>
                </form>
              )}

              {apiProduct && (
                <section className="create-panel">
                  <div className="panel-head">
                    <div><h3>API sản phẩm: {apiProduct.name}</h3><p className="muted"><code>{apiProduct.product_id}</code> · Chỉ xác thực License Key</p></div>
                    <button type="button" className="plain" onClick={() => { setApiProduct(null); setApiToken(""); setApiLink(""); }}>Đóng</button>
                  </div>
                  {apiToken && apiLink && (
                    <div style={{ marginBottom: 14 }}>
                      <strong>API Link mới — chỉ hiển thị một lần</strong>
                      <p className="muted">Hãy lưu lại ngay. Token gốc không được lưu trong cơ sở dữ liệu.</p>
                      <label>API Link</label>
                      <div className="actions"><code style={{ overflowWrap: "anywhere" }}>{apiLink}</code><button type="button" className="secondary" onClick={() => copyApiValue(apiLink)}><Copy size={15}/> Sao chép</button></div>
                      <label>API Token</label>
                      <div className="actions"><code style={{ overflowWrap: "anywhere" }}>{apiToken}</code><button type="button" className="secondary" onClick={() => copyApiValue(apiToken)}><Copy size={15}/> Sao chép</button></div>
                    </div>
                  )}
                  <div className="actions" style={{ marginBottom: 14 }}>
                    <button type="button" className="primary" disabled={apiBusy} onClick={() => createProductApi(false)}><Plus size={15}/> Tạo API Link</button>
                    <button type="button" className="secondary" disabled={apiBusy || !apiLinks.some((x) => x.status === "active")} onClick={() => createProductApi(true)}>Tạo lại / đổi Token</button>
                    <button type="button" className="danger" disabled={apiBusy || !apiLinks.some((x) => x.status === "active")} onClick={revokeProductApi}>Thu hồi API</button>
                  </div>
                  <div className="table-wrap"><table>
                    <thead><tr><th>Token</th><th>Trạng thái</th><th>Tạo lúc</th><th>Dùng gần nhất</th></tr></thead>
                    <tbody>{apiLinks.length === 0 ? <tr><td colSpan={4}>Chưa có API Link.</td></tr> : apiLinks.map((link) => (
                      <tr key={link.id}><td><code>{link.token_prefix}••••••••</code></td><td><span className={"badge " + (link.status === "active" ? "active" : "revoked")}>{link.status === "active" ? "Active" : "Revoked"}</span></td><td>{fmt(link.created_at)}</td><td>{fmt(link.last_used_at)}</td></tr>
                    ))}</tbody>
                  </table></div>
                  {apiBusy && <p className="muted">Đang xử lý...</p>}
                </section>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Tên</th>
                      <th>product_id</th>
                      <th>Phiên bản</th>
                      <th>License</th>
                      <th>Thiết bị</th>
                      <th>Trạng thái</th>
                      <th>Tạo lúc</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.length === 0 && (
                      <tr>
                        <td colSpan={8}>
                          <div className="empty">Chưa có sản phẩm.</div>
                        </td>
                      </tr>
                    )}
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          {p.description && (
                            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                              {p.description}
                            </div>
                          )}
                        </td>
                        <td>
                          <code>{p.product_id}</code>
                        </td>
                        <td>{p.current_version || <span className="muted">—</span>}</td>
                        <td>{p.license_count ?? 0}</td>
                        <td>{p.device_count ?? 0}</td>
                        <td>
                          <span
                            className={
                              "badge " + (p.is_active ? "active" : "revoked")
                            }
                          >
                            {p.is_active ? "Active" : "Disabled"}
                          </span>
                        </td>
                        <td>{fmt(p.created_at)}</td>
                        <td>
                          <div className="actions">
                            <button type="button" className="icon-btn" title="Quản lý API sản phẩm" disabled={!isOwner} onClick={() => openProductApi(p)}><Link2 size={14} /></button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="Đổi tên"
                              disabled={!isOwner}
                              onClick={() => renameProduct(p)}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title={p.is_active ? "Vô hiệu hóa" : "Kích hoạt"}
                              disabled={!isOwner}
                              onClick={() => toggleProduct(p)}
                            >
                              <Power size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Xóa"
                              disabled={!isOwner}
                              onClick={() => deleteProduct(p)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ---------- BULK GENERATOR ---------- */}
          {tab === "bulk" && (
            <>
              <div className="toolbar">
                <div>
                  <h2>Tạo Key hàng loạt</h2>
                  <p className="muted">
                    Tạo nhiều Key cùng lúc, Key ngẫu nhiên và không
                    trùng lặp (tối đa 500 key/lần).
                  </p>
                </div>
              </div>

              <form className="create-panel" onSubmit={submitBulk}>
                <div className="form-grid">
                  <label>
                    Số lượng Key
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={bulkQuantity}
                      onChange={(e) => setBulkQuantity(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Giới hạn thiết bị / Key
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={bulkDeviceLimit}
                      onChange={(e) => setBulkDeviceLimit(e.target.value)}
                      required
                    />
                  </label>
                </div>

                <div className="field" style={{ margin: "14px 0" }}>
                  <label>Sản phẩm được cấp quyền (chọn nhiều)</label>
                  <div className="check-list">
                    {products.filter((p) => p.is_active).length === 0 && (
                      <span className="muted">
                        Chưa có sản phẩm active. Hãy thêm ở tab Sản phẩm.
                      </span>
                    )}
                    {products
                      .filter((p) => p.is_active)
                      .map((p) => (
                        <label
                          key={p.product_id}
                          className={
                            "check-item" +
                            (bulkProducts.includes(p.product_id) ? " active" : "")
                          }
                        >
                          <input
                            type="checkbox"
                            checked={bulkProducts.includes(p.product_id)}
                            onChange={() => toggleBulkProduct(p.product_id)}
                          />
                          {p.name}
                          <code style={{ marginLeft: 4 }}>{p.product_id}</code>
                        </label>
                      ))}
                  </div>
                </div>

                <div className="field">
                  <label>Thời hạn (áp dụng cho mọi Key trong lô)</label>
                  <div className="duration-row">
                    <label>
                      Ngày
                      <input
                        type="number"
                        min={0}
                        value={bulkDays}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkDays(e.target.value)}
                      />
                    </label>
                    <label>
                      Giờ
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={bulkHours}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkHours(e.target.value)}
                      />
                    </label>
                    <label>
                      Phút
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={bulkMinutes}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkMinutes(e.target.value)}
                      />
                    </label>
                    <label>
                      Giây
                      <input
                        type="number"
                        min={0}
                        max={59}
                        value={bulkSeconds}
                        disabled={bulkPermanent}
                        onChange={(e) => setBulkSeconds(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={bulkPermanent}
                      onChange={(e) => setBulkPermanent(e.target.checked)}
                    />
                    Vĩnh viễn (không hết hạn)
                  </label>
                </div>

                <div className="form-grid" style={{ marginTop: 14 }}>
                  <label>
                    Trạng thái ban đầu
                    <select
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value)}
                    >
                      <option value="active">Active</option>
                      <option value="revoked">Revoked</option>
                    </select>
                  </label>
                  <label>
                    Notes (tùy chọn)
                    <input
                      value={bulkNotes}
                      onChange={(e) => setBulkNotes(e.target.value)}
                      placeholder="Vd: Đợt giveaway tháng 12"
                    />
                  </label>
                </div>

                <div className="form-actions">
                  <button className="primary" type="submit" disabled={busy}>
                    {busy ? "Đang tạo..." : "Tạo License hàng loạt"}
                  </button>
                </div>
              </form>

              {bulkResult && (
                <div className="card-panel">
                  <div className="panel-head">
                    <h3>Kết quả</h3>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="secondary"
                        onClick={copyAllBulkKeys}
                      >
                        <Copy size={15} /> Copy All
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={exportBulkCSV}
                      >
                        <Download size={15} /> Export CSV
                      </button>
                    </div>
                  </div>
                  <p className="muted" style={{ fontSize: 13 }}>
                    Thành công: <strong style={{ color: "var(--green)" }}>{bulkResult.success_count}</strong>
                    {"  "}• Thất bại:{" "}
                    <strong style={{ color: "var(--red)" }}>{bulkResult.failed_count}</strong>
                  </p>
                  <div
                    className="table-wrap"
                    style={{ maxHeight: 320 }}
                  >
                    <table>
                      <thead>
                        <tr>
                          <th>Key</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bulkResult.keys.map((k) => (
                          <tr key={k}>
                            <td className="mono">{k}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ---------- SHORTLINK INVENTORY ---------- */}
          {tab === "shortlinks" && (
            <>
              <div className="stats">
                <div className="stat"><div className="stat-icon"><KeyRound size={18} /></div><span>Tổng License</span><strong>{shortlinkStats.total}</strong></div>
                <div className="stat"><div className="stat-icon green"><Link2 size={18} /></div><span>Đã có Shortlink</span><strong>{shortlinkStats.linked}</strong></div>
                <div className="stat"><div className="stat-icon orange"><RefreshCw size={18} /></div><span>Chưa có Shortlink</span><strong>{shortlinkStats.unlinked}</strong></div>
              </div>

              <div className="panel" style={{ padding: 20, marginBottom: 18 }}>
                <h2>Tự động tạo Shortlink qua Link4m</h2>
                <p className="muted">
                  Lấy các Key chưa có Shortlink, tạo trang hiển thị Key riêng
                  (<code>/key/...</code>) rồi rút gọn qua Link4m. Cần cấu hình biến môi
                  trường <code>LINK4M_API_TOKEN</code> trên Vercel trước khi dùng.
                </p>
                <div className="actions" style={{ marginTop: 10, flexWrap: "wrap" }}>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={genQuantity}
                    onChange={(e) => setGenQuantity(e.target.value)}
                    style={{ width: 120 }}
                    disabled={genRunning}
                  />
                  <button
                    type="button"
                    className="primary"
                    disabled={genRunning}
                    onClick={generateShortlinks}
                  >
                    {genRunning ? (
                      "Đang tạo..."
                    ) : (
                      <>
                        <Link2 size={15} /> Generate Shortlinks
                      </>
                    )}
                  </button>
                </div>

                {genWarning && (
                  <p className="muted" style={{ color: "var(--orange)", marginTop: 8 }}>
                    {genWarning}
                  </p>
                )}

                {genProgress.total > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width:
                            ((genProgress.done / genProgress.total) * 100).toFixed(2) + "%",
                        }}
                      />
                    </div>
                    <p className="muted" style={{ marginTop: 6, fontSize: 12.5 }}>
                      Đã xử lý {genProgress.done}/{genProgress.total} — Thành công:{" "}
                      {genProgress.success} — Thất bại: {genProgress.fail}
                    </p>
                  </div>
                )}

                {genResults.length > 0 && (
                  <div className="table-wrap" style={{ marginTop: 12 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Key</th>
                          <th>Kết quả</th>
                          <th>Short URL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {genResults.map((r, i) => (
                          <tr key={i}>
                            <td className="mono">{r.key}</td>
                            <td>
                              {r.error ? (
                                <span className="badge revoked" title={r.error}>
                                  Thất bại
                                </span>
                              ) : (
                                <span className="badge active">Thành công</span>
                              )}
                              {r.error && (
                                <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                                  {r.error}
                                </div>
                              )}
                            </td>
                            <td className="mono" style={{ maxWidth: 220, overflowWrap: "anywhere" }}>
                              {r.short_url || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="panel" style={{ padding: 20, marginBottom: 18 }}>
                <h2>Nhập các link đã được rút gọn trước đây</h2>
                <p className="muted">Mỗi dòng theo định dạng <code>LICENSE_KEY | SHORT_URL</code>. Hệ thống chỉ ghi nhận link có sẵn, không gọi dịch vụ rút gọn. Key đã có bản ghi sẽ được bỏ qua và không bị ghi đè.</p>
                <textarea
                  value={shortlinkImport}
                  onChange={(e) => setShortlinkImport(e.target.value)}
                  placeholder={`MR0C-XXXXXX-XXXXXX-XXXXXX | https://short.example/abc\nMR0C-YYYYYY-YYYYYY-YYYYYY | https://short.example/def`}
                  rows={5}
                  style={{ width: "100%", resize: "vertical", margin: "10px 0" }}
                />
                <div className="actions">
                  <button type="button" className="primary" disabled={busy || !shortlinkImport.trim()} onClick={async () => {
                    const records = shortlinkImport.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
                      const parts = line.split("|");
                      return { license_key: (parts.shift() || "").trim(), short_url: parts.join("|").trim() };
                    });
                    if (records.some((r) => !r.license_key || !r.short_url)) { flash("Sai định dạng. Dùng LICENSE_KEY | SHORT_URL.", true); return; }
                    setBusy(true);
                    const res = await fetch("/api/shortlinks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ records }) });
                    const data = await res.json();
                    setBusy(false);
                    if (!res.ok) { flash(data.error || "Không thể nhập link.", true); return; }
                    setShortlinkImport("");
                    flash(data.message || "Đã nhập dữ liệu.");
                    loadShortlinks();
                  }}><Plus size={15} /> Lưu link đã có</button>
                  <button type="button" className="secondary" onClick={() => { setShortlinkImport(""); }}>Xóa nội dung</button>
                </div>
              </div>

              <div className="toolbar">
                <div><h2>Danh sách Key và trạng thái link</h2><p className="muted">Chỉ các key chưa có bản ghi Shortlink mới nằm trong nhóm chưa liên kết.</p></div>
              </div>
              <div className="filters">
                <div className="search-box"><Search size={16} /><input placeholder="Tìm Key..." value={shortlinkQuery} onChange={(e) => setShortlinkQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && loadShortlinks()} /></div>
                <select value={shortlinkFilter} onChange={(e) => setShortlinkFilter(e.target.value)} style={{ width: 190 }}>
                  <option value="all">Tất cả trạng thái</option><option value="linked">Đã có link</option><option value="unlinked">Chưa có link</option>
                </select>
                <button type="button" className="secondary" onClick={loadShortlinks}><RefreshCw size={15} /> Làm mới</button>
              </div>
              <div className="table-wrap">
                <table><thead><tr><th>Key</th><th>Trạng thái Key</th><th>Trạng thái Shortlink</th><th>Short URL</th><th>Trang Key đích</th><th>Ngày ghi nhận</th><th>Thao tác</th></tr></thead>
                  <tbody>
                    {shortlinkRows.length === 0 && <tr><td colSpan={7}><div className="empty">Không có dữ liệu phù hợp.</div></td></tr>}
                    {shortlinkRows.map((row) => <tr key={row.id}>
                      <td className="mono">{row.key}</td>
                      <td><span className={"badge " + (row.status === "revoked" ? "revoked" : "active")}>{row.status}</span></td>
                      <td>
                        <span className={"badge " + (row.shortlink_status === "linked" ? "active" : "pending")}>{row.shortlink_status === "linked" ? "Đã có link" : "Chưa có link"}</span>
                        {row.source === "link4m" && <span className="badge product" style={{ marginLeft: 6 }}>Link4m</span>}
                      </td>
                      <td className="mono" style={{ maxWidth: 220, overflowWrap: "anywhere" }}>{row.short_url || "—"}</td>
                      <td className="mono" style={{ maxWidth: 220, overflowWrap: "anywhere" }}>{row.key_page_url || "—"}</td>
                      <td>{fmt(row.shortlink_created_at)}</td>
                      <td>
                        <div className="actions">
                          {row.short_url && (
                            <button type="button" className="icon-btn" title="Sao chép Shortlink" onClick={() => { navigator.clipboard.writeText(row.short_url!); flash("Đã sao chép Shortlink."); }}><Copy size={14} /></button>
                          )}
                          {row.short_url && (
                            <button type="button" className="icon-btn" title="Mở Shortlink" onClick={() => window.open(row.short_url!, "_blank", "noopener,noreferrer")}><Link2 size={14} /></button>
                          )}
                          {!row.short_url && <span className="muted">Chưa ghi nhận</span>}
                        </div>
                      </td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ---------- GETKEY LINK POOL ---------- */}
          {tab === "getkey" && (
            <>
              <div className="panel" style={{ padding: 20, marginBottom: 18 }}>
                <h2>Thêm Link4m vào kho GetKey</h2>
                <p className="muted">Mỗi link được gắn với một sản phẩm. Mỗi lượt GET KEY chỉ cấp một link chưa dùng thuộc đúng sản phẩm đó.</p>
                <div className="field" style={{ marginTop: 12 }}>
                  <label>Sản phẩm</label>
                  <select value={getkeyProduct} onChange={(e) => setGetkeyProduct(e.target.value)} style={{ width: "100%" }}>
                    <option value="">-- Chọn sản phẩm --</option>
                    {products.map((p) => <option key={p.product_id} value={p.product_id}>{p.name} ({p.product_id})</option>)}
                  </select>
                </div>
                <div className="field" style={{ marginTop: 12 }}>
                  <label>Danh sách Link4m (mỗi dòng một link)</label>
                  <textarea rows={6} value={getkeyLinks} onChange={(e) => setGetkeyLinks(e.target.value)} placeholder="https://link4m.com/xxxxxx\\nhttps://link4m.com/yyyyyy" style={{ width: "100%", resize: "vertical" }} />
                </div>
                <button type="button" className="primary" style={{ marginTop: 12 }} disabled={busy} onClick={addGetkeyLinks}><Plus size={16}/> Thêm link vào kho</button>
              </div>
              <div className="toolbar">
                <div><h2>Kho Link GetKey</h2><p className="muted">Link đã cấp được đánh dấu đã dùng và không thể cấp lại.</p></div>
                <div className="actions">
                  <button className="secondary" type="button" onClick={loadGetkeyLinks}><RefreshCw size={15}/> Làm mới</button>
                  <button className="danger" type="button" disabled={busy || getkeyRows.length === 0} onClick={() => deleteGetkeyLinks(true)}><Trash2 size={15}/> Xóa hết</button>
                </div>
              </div>
              {selectedGetkeyIds.size > 0 && (
                <div className="toolbar" style={{ marginBottom: 10 }}>
                  <strong>Đã chọn {selectedGetkeyIds.size} link</strong>
                  <div className="actions">
                    <button className="secondary" type="button" disabled={busy} onClick={() => setSelectedGetkeyIds(new Set())}>Bỏ chọn</button>
                    <button className="danger" type="button" disabled={busy} onClick={() => deleteGetkeyLinks(false)}><Trash2 size={15}/> Xóa đã chọn</button>
                  </div>
                </div>
              )}
              <div className="table-wrap"><table><thead><tr><th style={{ width: 36 }}><input type="checkbox" checked={getkeyRows.length > 0 && getkeyRows.every((r) => selectedGetkeyIds.has(r.id))} onChange={toggleAllGetkeyLinks} aria-label="Chọn tất cả link GetKey"/></th><th>Link4m</th><th>Sản phẩm</th><th>Trạng thái</th><th>Ngày thêm</th><th>Ngày cấp</th><th>Thao tác</th></tr></thead><tbody>
                {getkeyRows.length === 0 && <tr><td colSpan={7}><div className="empty">Kho GetKey đang trống.</div></td></tr>}
                {getkeyRows.map((r) => <tr key={r.id}>
                  <td><input type="checkbox" checked={selectedGetkeyIds.has(r.id)} onChange={() => toggleGetkeySelection(r.id)} aria-label={"Chọn link " + r.short_url}/></td>
                  <td className="mono" style={{ overflowWrap: "anywhere" }}>{r.short_url}</td><td>{r.product_name} <code>{r.product_id}</code></td><td><span className={"badge " + (r.claimed_at ? "revoked" : "active")}>{r.claimed_at ? "Đã cấp" : "Còn hàng"}</span></td><td>{fmt(r.created_at)}</td><td>{fmt(r.claimed_at)}</td>
                  <td><button type="button" className="danger" disabled={busy} onClick={() => void deleteGetkeyLinks(false, [r.id])}><Trash2 size={14}/> Xóa</button></td>
                </tr>)}
              </tbody></table></div>
            </>
          )}

          {/* ---------- DEVICE MANAGER ---------- */}
          {tab === "devices" && (
            <>
              <div className="toolbar">
                <div>
                  <h2>Quản lý thiết bị</h2>
                  <p className="muted">
                    Toàn bộ thiết bị đã đăng ký trên mọi License. Cấm một Device ID sẽ chặn thiết bị đó ở tất cả License và sản phẩm.
                  </p>
                </div>
              </div>

              <div className="filters">
                <div className="search-box">
                  <Search size={16} />
                  <input
                    placeholder="Tìm Device ID, tên thiết bị hoặc Key..."
                    value={deviceQuery}
                    onChange={(e) => setDeviceQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadDevices()}
                  />
                </div>
                <select
                  value={deviceProductFilter}
                  onChange={(e) => setDeviceProductFilter(e.target.value)}
                  style={{ width: 200 }}
                >
                  <option value="all">Tất cả sản phẩm</option>
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => loadDevices()}
                >
                  <RefreshCw size={15} /> Làm mới
                </button>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Device ID</th>
                      <th>Tên thiết bị</th>
                      <th>Key</th>
                      <th>Sản phẩm</th>
                      <th>Đăng ký lúc</th>
                      <th>Xác thực cuối</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devices.length === 0 && (
                      <tr>
                        <td colSpan={8}>
                          <div className="empty">Chưa có thiết bị nào.</div>
                        </td>
                      </tr>
                    )}
                    {devices.map((d) => (
                      <tr key={d.id}>
                        <td className="mono">{d.device_id}</td>
                        <td>{d.device_name || <span className="muted">—</span>}</td>
                        <td className="mono">{d.license_key || "—"}</td>
                        <td>
                          {d.product_ids.map((pid) => (
                            <span key={pid} className="badge product">
                              {pid}
                            </span>
                          ))}
                        </td>
                        <td>{fmt(d.first_seen_at)}</td>
                        <td>{fmt(d.last_seen_at)}</td>
                        <td>
                          <span
                            className={"badge " + (d.banned ? "revoked" : "active")}
                          >
                            {d.banned ? "Bị cấm toàn hệ thống" : "Hoạt động"}
                          </span>
                        </td>
                        <td>
                          <div className="actions">
                            <button
                              type="button"
                              className={"icon-btn " + (d.banned ? "" : "danger")}
                              title={d.banned ? "Bỏ cấm thiết bị trên toàn hệ thống" : "Cấm thiết bị trên toàn hệ thống"}
                              disabled={busy}
                              onClick={() => revokeDevice(d)}
                            >
                              {d.banned ? <ShieldCheck size={14} /> : <ShieldOff size={14} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === "getkey-custom" && isOwner && <GetkeyCustomPanel />}
          {tab === "expansion" && isOwner && <ManagerExpansion />}
          {tab === "featureSuite" && access && <FeatureSuite role={access.role} />}
          {tab === "platform" && isOwner && <ManagerPlatformStudio />}
          {tab === "governance" && access && <GovernanceCenter role={access.role as "owner"|"manager_owner"|"subadmin"} />}
          {tab === "plugins" && isOwner && <PluginMarketplace onOpen={(action) => {
            if (action === "governance") { navTo("governance"); return; }
            if (action === "devices") { navTo("devices"); return; }
            const sections: Record<string,string> = { analytics:"analytics", tasks:"tasks", releases:"releases", workspace:"workspace", api:"api" };
            if (sections[action]) { setManagementTab(sections[action]); navTo("admin"); }
          }} />}
          {tab === "database" && isOwner && <DatabaseExplorer /> }
          {tab === "ecosystem" && access && <EcosystemCenter
            role={access.role}
            permissions={access.permissions}
            onOpen={(action) => {
              if (action === "governance") { setTab("governance"); setSidebarOpen(false); return; }
              if (action === "plugins") { navTo("plugins"); return; }
              if (action === "database") { navTo("database"); return; }
              const adminSections: Record<string,string> = {
                activity:"activity", workspace:"workspace", dashboard:"dashboard",
                notifications:"notifications", analytics:"analytics", backup:"backup",
                api:"api", system:"system", releases:"releases", tasks:"tasks", hub:"hub"
              };
              if (adminSections[action]) {
                if (!isOwner) { flash("Module này cần quyền Server Owner.", true); return; }
                setManagementTab(adminSections[action]);
                setTab("admin");
                return;
              }
              if (action === "support") { navTo("support"); return; }
              if (action === "guide") { navTo("guide"); return; }
              if (action === "identity") {
                if (!hasPermission("chat.use")) { flash("Bạn chưa được cấp quyền hồ sơ cá nhân.", true); return; }
                setOpenIdentityProfile(true); navTo("internal"); return;
              }
              flash("Module đang được kết nối với hệ thống hiện có.");
            }}
          />}
          {tab === "news" && <NewsBoard />}
          {tab === "support" && <SupportHub canChat={isOwner || access?.permissions.includes("support.chat") === true || access?.permissions.includes("support.manage") === true} canDelete={isOwner || access?.permissions.includes("support.delete") === true} />}
          {tab === "internal" && <InternalHub mode="chat" initialProfileOpen={openIdentityProfile} />}
          {tab === "owners" && isOwner && <OwnerManager />}
          {tab === "modders" && canManageModders && <InternalHub mode="accounts" />}
          {tab === "subadmins" && isOwner && <InternalHub mode="accounts" />}

          {/* ---------- ONE UNIFIED MANAGEMENT AREA ---------- */}
          {tab === "admin" && isOwner && (
            <section style={{ display: "grid", gap: 14 }}>
              <div className="management-nav">
                {([
                  ["Tổng quan", [["dashboard","Bảng điều khiển"],["analytics","Thống kê"],["activity","Nhật ký hoạt động"],["notifications","Thông báo"]]],
                  ["Vận hành", [["maintenance","Bảo trì"],["expiring","Key sắp hết hạn"],["search","Tìm kiếm nâng cao"],["history","Lịch sử GetKey"],["backup","Sao lưu / Khôi phục"]]],
                  ["Key & sản phẩm", [["product-settings","Cài đặt sản phẩm"],["releases","Phiên bản sản phẩm"],["groups","Nhóm Key"],["categories","Danh mục sản phẩm"],["flags","Cờ tính năng"],["changelog","Lịch sử cập nhật"],["keygive","Keygive · Key quà"]]],
                  ["Tích hợp & tự động", [["api","Khóa API"],["webhooks","Webhook"],["deliveries","Lịch sử gửi webhook"],["tasks","Lịch tự động"]]],
                  ["Quản trị", [["security","Bảo mật"],["approvals","Xác nhận thao tác"],["resetkeys","Reset Key"],["system","Tình trạng hệ thống"],["modders","Quản lý Modder"],["workspace","Workspace"],["hub","MR0C Hub"]]],
                  ["Cá nhân hóa", [["settings","Tùy chỉnh"]]]
                ] as const).map(([group, items]) => (
                  <div className="management-nav-group" key={group}>
                    <span>{group}</span>
                    <div>
                      {items.map(([id, label]) => (
                        <button key={id} type="button" className={managementTab === id ? "active" : ""} onClick={() => setManagementTab(id)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {["dashboard","maintenance","expiring","activity","search","history","analytics","notifications","backup","product-settings","settings"].includes(managementTab) && <AdminTools products={products} activeTab={managementTab} hideNavigation onTabChange={setManagementTab} />}
              {["security","releases","api","webhooks","deliveries","tasks","groups","categories","flags","changelog","approvals","system"].includes(managementTab) && <AdminCenter products={products} activeTab={managementTab} hideNavigation onTabChange={setManagementTab} />}
              {managementTab === "resetkeys" && <ResetKeyCenter mode="requests" />}
              {managementTab === "keygive" && (
                <>
                  <div className="panel" style={{ padding: 20, marginBottom: 18 }}>
                    <div className="toolbar">
                      <div>
                        <h2>Tạo Keygive</h2>
                        <p className="muted">Key quà tặng riêng, có thời hạn, giới hạn thiết bị và chỉ áp dụng cho một sản phẩm được chọn.</p>
                      </div>
                      <span className="badge product">KEYGIVE</span>
                    </div>
                    <form className="create-panel" onSubmit={createGiveaway}>
                      <div className="form-grid">
                        <label>Sản phẩm áp dụng
                          <select value={giveawayProduct} onChange={(e) => setGiveawayProduct(e.target.value)} required>
                            <option value="">-- Chọn sản phẩm --</option>
                            {products.filter((p) => p.is_active).map((p) => <option key={p.product_id} value={p.product_id}>{p.name} ({p.product_id})</option>)}
                          </select>
                        </label>
                        <label>Số lượng Key
                          <input type="number" min={1} max={100} value={giveawayQuantity} onChange={(e) => setGiveawayQuantity(e.target.value)} required />
                        </label>
                        <label>Giới hạn thiết bị tối đa
                          <input type="number" min={1} max={1000} value={giveawayDeviceLimit} onChange={(e) => setGiveawayDeviceLimit(e.target.value)} required />
                        </label>
                      </div>
                      <div className="field">
                        <label>Thời hạn sử dụng</label>
                        <div className="duration-row">
                          <label>Ngày<input type="number" min={0} value={giveawayDays} disabled={giveawayPermanent} onChange={(e) => setGiveawayDays(e.target.value)} /></label>
                          <label>Giờ<input type="number" min={0} max={23} value={giveawayHours} disabled={giveawayPermanent} onChange={(e) => setGiveawayHours(e.target.value)} /></label>
                          <label>Phút<input type="number" min={0} max={59} value={giveawayMinutes} disabled={giveawayPermanent} onChange={(e) => setGiveawayMinutes(e.target.value)} /></label>
                          <label>Giây<input type="number" min={0} max={59} value={giveawaySeconds} disabled={giveawayPermanent} onChange={(e) => setGiveawaySeconds(e.target.value)} /></label>
                        </div>
                        <label className="checkbox-row"><input type="checkbox" checked={giveawayPermanent} onChange={(e) => setGiveawayPermanent(e.target.checked)} /> Key không hết hạn</label>
                        <p className="muted" style={{ fontSize: 12 }}>Thời hạn bắt đầu tính từ lần kích hoạt hợp lệ đầu tiên.</p>
                      </div>
                      <div className="form-actions">
                        <button className="primary" type="submit" disabled={busy || !hasPermission("keys.manage")}>{busy ? "Đang tạo..." : "Tạo Keygive"}</button>
                      </div>
                    </form>
                  </div>
                  <div className="toolbar">
                    <div><h2>Danh sách Keygive</h2><p className="muted">Các key quà được lưu chung trong hệ thống License hiện tại.</p></div>
                    <button className="secondary" type="button" onClick={() => void loadGiveawayKeys()}><RefreshCw size={15}/> Làm mới</button>
                  </div>
                  <div className="table-wrap"><table>
                    <thead><tr><th>Keygive</th><th>Sản phẩm</th><th>Trạng thái</th><th>Thiết bị</th><th>Thời hạn</th><th>Kích hoạt</th><th>Hết hạn</th><th>Thao tác</th></tr></thead>
                    <tbody>
                      {giveawayKeys.length === 0 && <tr><td colSpan={8}><div className="empty">Chưa có Keygive nào.</div></td></tr>}
                      {giveawayKeys.map((item) => <tr key={item.id}>
                        <td><span className="mono">{item.key}</span><div><span className="badge product">KEYGIVE</span></div></td>
                        <td>{(item.products || []).map((p) => <span key={p.product_id} className="badge product">{p.name}</span>)}</td>
                        <td><span className={"badge " + (item.status === "active" ? "active" : "revoked")}>{item.status === "active" ? "Active" : "Revoked"}</span>{!item.activated_at && item.status === "active" && <span className="badge pending">Chưa kích hoạt</span>}</td>
                        <td>{item.devices_used || 0} / {item.device_limit}</td>
                        <td>{formatDuration(item.duration_seconds, item.is_permanent)}</td>
                        <td>{fmt(item.activated_at)}</td>
                        <td>{item.is_permanent ? "Vĩnh viễn" : fmt(item.expires_at)}</td>
                        <td><div className="actions"><button type="button" className="icon-btn" title="Sao chép" onClick={() => copyKey(item.key)}><Copy size={14}/></button><button type="button" className="icon-btn" title={item.status === "active" ? "Khóa" : "Mở khóa"} disabled={!hasPermission("keys.manage")} onClick={() => void toggleKey(item)}>{item.status === "active" ? <Ban size={14}/> : <Power size={14}/>}</button></div></td>
                      </tr>)}
                    </tbody>
                  </table></div>
                </>
              )}
  
              {managementTab === "hub" && <FeatureCenter initialSection={hubInitialSection} />}
              {managementTab === "modders" && <InternalHub mode="accounts" />}
              {managementTab === "workspace" && <WorkspaceHub />}
            </section>
          )}

          {/* ---------- GUIDE ---------- */}
          {tab === "guide" && (
            <div className="guide-card">
              <h2>AI / Developer Hướng dẫn tích hợp</h2>
              <p className="muted">
                Tải tài liệu hướng dẫn để gửi cho công cụ AI hoặc người phát triển khi tích
                hợp giấy phép vào sản phẩm mới.
              </p>
              <ul>
                <li>Địa chỉ API xác thực giấy phép</li>
                <li>Cấu trúc dữ liệu gửi và nhận chuẩn</li>
                <li>Cách quản lý mã thiết bị ổn định</li>
                <li>Các nguyên tắc bảo mật quan trọng</li>
                <li>Ví dụ mã TypeScript / JavaScript</li>
              </ul>
              <div>
                <button
                  type="button"
                  className="primary"
                  onClick={downloadGuide}
                  disabled={busy}
                >
                  <Download size={17} /> DOWNLOAD AI INTEGRATION GUIDE
                </button>
              </div>
              <p className="muted" style={{ fontSize: 12 }}>
                File: <code>AI_LICENSE_INTEGRATION.txt</code>
              </p>
              <div style={{ marginTop: 18 }}>
                <h3>Prompt 2 — Add Key Entry Menu</h3>
                <p className="muted">
                  Hướng dẫn AI thêm màn hình nhập Key trước menu game/sản phẩm.
                  Chỉ hiện menu chính sau khi MR0C xác thực Key thành công.
                </p>
                <button
                  type="button"
                  className="secondary"
                  onClick={downloadKeyMenuPrompt}
                >
                  <Download size={17} /> DOWNLOAD KEY MENU PROMPT
                </button>
              </div>
              <p className="muted" style={{ fontSize: 12 }}>
                File: <code>AI_KEY_MENU_INTEGRATION.txt</code>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Detail modal */}
      {detailKey && (
        <div className="modal-backdrop" onClick={() => setDetailKey(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div>
                <h3>Chi tiết Key</h3>
                <p className="mono muted">{detailKey.key}</p>
              </div>
              <button
                type="button"
                className="plain"
                onClick={() => setDetailKey(null)}
              >
                Đóng
              </button>
            </div>
            <p className="muted" style={{ fontSize: 13 }}>
              Thiết bị đã kích hoạt: {detailKey.devices?.length ?? 0} /{" "}
              {detailKey.device_limit}
            </p>
            <div className="device-list">
              {(detailKey.devices ?? []).length === 0 && (
                <div className="empty">Chưa có thiết bị nào.</div>
              )}
              {(detailKey.devices ?? []).map((d) => (
                <div key={d.id} className="device-item">
                  <div>
                    <div className="mono">{d.device_id}</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {d.device_name || "Thiết bị chưa đặt tên"}
                    </div>
                  </div>
                  <div className="muted" style={{ fontSize: 12, textAlign: "right" }}>
                    <div>First: {fmt(d.first_seen_at)}</div>
                    <div>Last: {fmt(d.last_seen_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Renew modal */}
      {renewKey && (
        <div className="modal-backdrop" onClick={() => setRenewKey(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div>
                <h3>Gia hạn License</h3>
                <p className="mono muted">{renewKey.key}</p>
              </div>
              <button
                type="button"
                className="plain"
                onClick={() => setRenewKey(null)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={submitRenew}>
              <div className="duration-row">
                <label>
                  Ngày
                  <input
                    type="number"
                    min={0}
                    value={rDays}
                    disabled={rPermanent}
                    onChange={(e) => setRDays(e.target.value)}
                  />
                </label>
                <label>
                  Giờ
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={rHours}
                    disabled={rPermanent}
                    onChange={(e) => setRHours(e.target.value)}
                  />
                </label>
                <label>
                  Phút
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={rMinutes}
                    disabled={rPermanent}
                    onChange={(e) => setRMinutes(e.target.value)}
                  />
                </label>
                <label>
                  Giây
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={rSeconds}
                    disabled={rPermanent}
                    onChange={(e) => setRSeconds(e.target.value)}
                  />
                </label>
              </div>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={rPermanent}
                  onChange={(e) => setRPermanent(e.target.checked)}
                />
                Đặt thành vĩnh viễn
              </label>
              <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Key chưa kích hoạt: cập nhật thời lượng được cấp.
                <br />
                Key còn hạn: cộng thêm vào hạn hiện tại.
                <br />
                Key hết hạn: tính từ thời điểm hiện tại.
              </p>
              <div className="form-actions">
                <button className="primary" type="submit" disabled={busy}>
                  {busy ? "Đang lưu..." : "Gia hạn"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Global page scroll controls */}
      <div aria-label="Điều hướng trang" style={{position:"fixed",right:18,bottom:"max(22px, env(safe-area-inset-bottom))",zIndex:120,display:"grid",gap:8}}>
        <button type="button" aria-label="Cuộn lên" title="Cuộn lên" onClick={() => window.scrollBy({top:-Math.max(window.innerHeight*0.8,400),behavior:"smooth"})} style={{width:46,height:46,borderRadius:14,border:"1px solid var(--line2)",background:"var(--panel)",color:"var(--text)",boxShadow:"0 6px 24px rgba(0,0,0,.24)",fontSize:23,fontWeight:800,cursor:"pointer"}}>↑</button>
        <button type="button" aria-label="Cuộn xuống" title="Cuộn xuống" onClick={() => window.scrollBy({top:Math.max(window.innerHeight*0.8,400),behavior:"smooth"})} style={{width:46,height:46,borderRadius:14,border:"1px solid var(--line2)",background:"var(--panel)",color:"var(--text)",boxShadow:"0 6px 24px rgba(0,0,0,.24)",fontSize:23,fontWeight:800,cursor:"pointer"}}>↓</button>
      </div>

      {/* Edit limit modal */}
      {editLimitKey && (
        <div className="modal-backdrop" onClick={() => setEditLimitKey(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="panel-head">
              <div>
                <h3>Đổi giới hạn thiết bị</h3>
                <p className="mono muted">{editLimitKey.key}</p>
              </div>
              <button
                type="button"
                className="plain"
                onClick={() => setEditLimitKey(null)}
              >
                Đóng
              </button>
            </div>
            <form onSubmit={submitLimit}>
              <label>
                Số thiết bị tối đa (1–1000)
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={newLimit}
                  onChange={(e) => setNewLimit(e.target.value)}
                  required
                />
              </label>
              <div className="form-actions">
                <button className="primary" type="submit" disabled={busy}>
                  {busy ? "Đang lưu..." : "Cập nhật"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
