import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import UrunListesiClient from "./UrunListesiClient";

export const metadata: Metadata = { title: "Root Kozmetik — Ürün Listesi" };

export default async function Page() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  return <UrunListesiClient />;
}
