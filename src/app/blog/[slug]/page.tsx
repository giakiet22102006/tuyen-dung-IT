import { redirect } from "next/navigation";

export default function LegacyBlogPostRedirectPage() {
  redirect("/blog");
}
