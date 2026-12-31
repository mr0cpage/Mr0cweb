import ResetKeyCenter from "@/components/ResetKeyCenter";

export const dynamic = "force-dynamic";

export default function ResetKeySettingsPage() {
  return (
    <main style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 16px", display: "grid", gap: 16 }}>
      <header>
        <p style={{ opacity: 0.7, margin: 0 }}>MR0C MANAGER / SERVER OWNER ONLY</p>
        <h1 style={{ margin: "8px 0" }}>Cấu hình email Reset Key</h1>
        <p style={{ opacity: 0.75, margin: 0 }}>Quản lý người gửi, nội dung email khôi phục và địa chỉ nhận thông báo quản trị.</p>
      </header>
      <ResetKeyCenter mode="settings" />
    </main>
  );
}
