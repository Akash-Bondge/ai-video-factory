import { ComingSoon } from "@/components/coming-soon";

export default function Page() {
  return <ComingSoon title="Settings" checkpoint="1c" items={["Storage location and low-space warnings", "Backup status", "Provider configuration (no providers connected in Phase 1)"]} />;
}
