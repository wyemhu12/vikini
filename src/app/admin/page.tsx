// Admin dashboard page - requires verified admin rank from DB
import { redirect } from "next/navigation";
import { requireAdminUser } from "@/lib/features/auth/requireApprovedUser";
import { UnauthorizedError } from "@/lib/utils/errors";
import AdminDashboard from "./components/AdminDashboard";

export default async function AdminPage() {
  let adminUserId: string | null = null;
  let redirectTarget: "/auth/signin" | "/" | null = null;

  try {
    const admin = await requireAdminUser();
    adminUserId = admin.userId;
  } catch (err: unknown) {
    redirectTarget = err instanceof UnauthorizedError ? "/auth/signin" : "/";
  }

  // Call redirect strictly outside try/catch so NEXT_REDIRECT is never caught
  if (redirectTarget || !adminUserId) {
    redirect(redirectTarget ?? "/");
  }

  return <AdminDashboard currentUserId={adminUserId} />;
}
