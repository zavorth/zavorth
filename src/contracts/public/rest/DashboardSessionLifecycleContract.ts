export type DashboardSessionLifecycleAction = 'fork' | 'resume' | 'rename' | 'archive' | 'delete';

export type DashboardSessionLifecycleResponse = {
  ok: boolean;
  action: DashboardSessionLifecycleAction;
  session: Record<string, unknown> | null;
  receipt: { id: string; status: 'applied' | 'not_found' | 'blocked'; action: DashboardSessionLifecycleAction };
};
