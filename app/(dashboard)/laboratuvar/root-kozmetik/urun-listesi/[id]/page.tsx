import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import UrunDetayClient from "./UrunDetayClient";

export const metadata: Metadata = { title: "Root Kozmetik — Ürün Detayı" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const { id } = await params;
  return <UrunDetayClient id={Number(id)} />;
}
