import { WorkspaceNavigation } from "@/components/workspace-navigation";

export function WorkspaceHeader({ displayName }: { displayName?: string | null }) {
  return <WorkspaceNavigation displayName={displayName}/>;
}
