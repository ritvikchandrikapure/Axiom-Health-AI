import { WorkspaceHero } from '../../components/layout/WorkspaceHero.jsx';
import { Building2, ShieldCheck, UserRound, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardBody, CardHeader, ErrorState, Skeleton, StatCard } from '../../components/ui/index.js';
import { useAsync } from '../../hooks/useAsync.js';
import { api, unwrap } from '../../lib/api.js';
import { chartTheme } from '../../lib/chartTheme.js';

const STATUS_COLOR = { trial: '#13B9D4', active: '#16A36A', deactivated: '#D29A30', suspended: '#D94C55', closed: '#8798AC' };

export default function SuperAdminDashboard() {
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/platform/stats')));
  return (
    <>
      <WorkspaceHero eyebrow="PLATFORM ADMINISTRATION" title="Platform overview" description="Manage organizations and platform activity. No clinical content is shown here." icon={ShieldCheck} actions={[{to:'/super-admin/organizations',label:'Organizations'},{to:'/super-admin/audit-logs',label:'Audit log'}]}/>
      {error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Organizations" value={data?.organizationsTotal} icon={Building2} loading={loading} />
            <StatCard label="User accounts" value={data?.usersTotal} icon={UserRound} loading={loading} />
            <StatCard label="Active memberships" value={data?.activeMemberships} icon={ShieldCheck} loading={loading} />
            <StatCard label="Patient records" value={data?.patientRecordsTotal} hint="Count only" icon={Users} loading={loading} />
          </div>
          <Card>
            <CardHeader title="Organizations by status" />
            <CardBody>
              {loading ? <Skeleton className="h-64" /> : (
                <div className="h-64" role="img" aria-label={`Organizations by status: ${data.organizationsByStatus.map((s) => `${s.status} ${s.count}`).join(', ')}`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.organizationsByStatus} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={chartTheme.grid} />
                      <XAxis dataKey="status" tickLine={false} axisLine={false} tick={chartTheme.tick} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={chartTheme.tick} />
                      <Tooltip cursor={chartTheme.cursor} {...chartTheme.tooltip} />
                      <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={56}>{data.organizationsByStatus.map((s) => <Cell key={s.status} fill={STATUS_COLOR[s.status]} />)}</Bar>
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
