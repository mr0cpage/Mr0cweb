import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import KeyDisplay from "./KeyDisplay";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "MR0C License Key",
  robots: { index: false, follow: false },
};

type PageProps = { params: Promise<{ publicId: string }> };
const PUBLIC_ID_PATTERN = /^[a-f0-9]{16,64}$/i;

export default async function PublicKeyPage({ params }: PageProps) {
  const { publicId: rawPublicId } = await params;
  const publicId = rawPublicId.toLowerCase();
  if (!PUBLIC_ID_PATTERN.test(publicId)) notFound();

  const db = createServiceClient();
  const { data: link, error } = await db
    .from("license_shortlinks")
    .select("public_id")
    .eq("public_id", publicId)
    .maybeSingle();

  if (error || !link) notFound();

  // Never fetch or serialize the license key in the initial page response.
  // The key is returned only by the server-side unlock endpoint after the
  // database confirms the tracked Link4m route was opened at least 60 seconds
  // ago and the linked key is still active and unexpired.
  return <KeyDisplay publicId={publicId} />;
}
