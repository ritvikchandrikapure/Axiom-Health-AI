import { WorkspaceHero } from '../../components/layout/WorkspaceHero.jsx';
import { Building2, UserCog, UserPlus, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardBody, CardHeader, EmptyState, ErrorState, Skeleton, StatCard } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { api, unwrap } from '../../lib/api.js';
import { chartTheme } from '../../lib/chartTheme.js';
import { roleLabel } from '../../lib/format.js';

export default function HospitalDashboard() {
  const { identity, can } = useAuth();
  const org = identity.activeOrganization;
  const allowed = can('organization:update');
  const { data, loading, error, refetch } = useAsync(async () => (allowed ? unwrap(await api.get('/organization/stats')) : null), [allowed]);
  const chart = data?.membersByRole.map((r) => ({ role: roleLabel(r.roleKey), count: r.count })) ?? [];

  return (
    <>
      <WorkspaceHero eyebrow="HOSPITAL WORKSPACE" title={org.name} description={`Welcome, ${identity.user.firstName}. Manage your daily hospital operations.`} icon={Building2} actions={[['appointment:read','/hospital/appointments','Appointments'],['patient:read','/hospital/patients','Patients'],['organization:update','/hospital/settings','Settings']].filter(([p])=>can(p)).map(([,to,label])=>({to,label}))}><span className="rounded-full border border-white/30 bg-white/10 px-3 py-1 text-xs font-semibold capitalize">{org.status}</span></WorkspaceHero>
      {!allowed ? (
        <Card><EmptyState icon={Users} title="Welcome" description="Use the menu to open the areas available to your role." /></Card>
      ) : error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Staff members" value={data?.staffTotal} icon={UserCog} loading={loading} />
            <StatCard label="Patients" value={data?.patientsTotal} icon={Users} loading={loading} />
            <StatCard label="New patients (30 days)" value={data?.patientsLast30Days} icon={UserPlus} loading={loading} />
          </div>
          <Card>
            <CardHeader title="Team by role" description="Active staff accounts in your organization." />
            <CardBody>
              {loading ? <Skeleton className="h-60" /> : chart.length === 0 ? <EmptyState title="No staff yet" /> : (
                <div className="h-60" role="img" aria-label={`Staff by role: ${chart.map((c) => `${c.role} ${c.count}`).join(', ')}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                      <XAxis dataKey="role" tickLine={false} axisLine={false} tick={chartTheme.tick} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={chartTheme.tick} />
                      <Tooltip cursor={chartTheme.cursor} {...chartTheme.tooltip} />
                      <Bar dataKey="count" fill={chartTheme.bar} radius={[8, 8, 0, 0]} maxBarSize={48} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
