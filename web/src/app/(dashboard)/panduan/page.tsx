import { redirect } from "next/navigation";

export default function PanduanPage() {
  redirect("/import?tab=guide");
}
