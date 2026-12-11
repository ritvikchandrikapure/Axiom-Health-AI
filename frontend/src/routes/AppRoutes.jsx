import { lazy, Suspense } from 'react';
import { Link, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Forbidden, FullPageLoader, PublicOnly, RequireAuth, RequirePermission, RequirePortal } from '../components/auth/guards.jsx';
import { PortalLayout } from '../components/layout/PortalLayout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { portalHome } from '../config/portals.js';

const L = (loader) => lazy(loader);
const OperationsOverview = L(() => import('../pages/administration/AdministrationPages.jsx').then(m => ({ default: m.OperationsOverview })));
const FeedbackPage = L(() => import('../pages/administration/AdministrationPages.jsx').then(m => ({ default: m.FeedbackPage })));
const ResourcesPage = L(() => import('../pages/administration/AdministrationPages.jsx').then(m => ({ default: m.ResourcesPage })));
const NotificationsPage = L(() => import('../pages/notifications/NotificationsPage.jsx'));
const FamilySafetyPage = L(() => import('../pages/family-safety/FamilySafetyPage.jsx'));
const PreventivePage = L(() => import('../pages/preventive/PreventivePage.jsx'));
const PatientConnected = L(() => import('../pages/connected/ConnectedPages.jsx').then(m => ({ default: m.PatientConnected })));
const PatientPayments = L(() => import('../pages/connected/ConnectedPages.jsx').then(m => ({ default: m.PatientPayments })));
const StaffConnected = L(() => import('../pages/connected/ConnectedPages.jsx').then(m => ({ default: m.StaffConnected })));
const PatientTransport = L(() => import('../pages/transport/TransportPages.jsx').then(m => ({ default: m.PatientTransport })));
const StaffTransport = L(() => import('../pages/transport/TransportPages.jsx').then(m => ({ default: m.StaffTransport })));
const EmergencyPublic = L(() => import('../pages/emergency/EmergencyPages.jsx').then(m => ({ default: m.EmergencyPublic })));
const LiveSosLocation = L(() => import('../pages/emergency/LiveSosLocation.jsx'));
const PatientEmergency = L(() => import('../pages/emergency/EmergencyPages.jsx').then(m => ({ default: m.PatientEmergency })));
const StaffEmergency = L(() => import('../pages/emergency/EmergencyPages.jsx').then(m => ({ default: m.StaffEmergency })));
const IdentifyEmergency = L(() => import('../pages/emergency/EmergencyPages.jsx').then(m => ({ default: m.IdentifyEmergency })));
const QueuePage = L(() => import('../components/journey/Journey.jsx').then(m => ({ default: m.QueuePage })));
const PatientCarePlan = L(() => import('../components/journey/Journey.jsx').then(m => ({ default: m.PatientCarePlan })));
const ClinicJoinLanding = L(() => import('../components/journey/Journey.jsx').then(m => ({ default: m.ClinicJoinLanding })));
const InstallPage = L(() => import('../pages/pwa/InstallPage.jsx'));
const LoginPage = L(() => import('../pages/auth/LoginPage.jsx'));
const RegisterOrganizationPage = L(() => import('../pages/auth/RegisterOrganizationPage.jsx'));
const RegisterPatientPage = L(() => import('../pages/auth/RegisterPatientPage.jsx'));
const ForgotPasswordPage = L(() => import('../pages/auth/PasswordFlowPages.jsx').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = L(() => import('../pages/auth/PasswordFlowPages.jsx').then((m) => ({ default: m.ResetPasswordPage })));
const VerifyEmailPage = L(() => import('../pages/auth/PasswordFlowPages.jsx').then((m) => ({ default: m.VerifyEmailPage })));
const AccountPage = L(() => import('../pages/account/AccountPage.jsx'));
const PatientsPage = L(() => import('../pages/shared/PatientsPage.jsx'));
const AuditLogPage = L(() => import('../pages/shared/AuditLogTable.jsx'));
const NotFoundPage = L(() => import('../pages/shared/SharedPages.jsx').then((m) => ({ default: m.NotFoundPage })));
const PlannedModulePage = L(() => import('../pages/shared/SharedPages.jsx').then((m) => ({ default: m.PlannedModulePage })));
const SuperAdminDashboard = L(() => import('../pages/super-admin/SuperAdminDashboard.jsx'));
const OrganizationsPage = L(() => import('../pages/super-admin/OrganizationsPage.jsx'));
const HospitalDashboard = L(() => import('../pages/hospital/HospitalDashboard.jsx'));
const TeamPage = L(() => import('../pages/hospital/TeamPage.jsx'));
const RolesPage = L(() => import('../pages/hospital/RolesPage.jsx'));
const SettingsPage = L(() => import('../pages/hospital/SettingsPage.jsx'));
const DoctorDashboard = L(() => import('../pages/doctor/DoctorDashboard.jsx'));
const CareDirectory = L(() => import('../pages/patient/CareDirectory.jsx'));
const PatientClinicHome = L(() => import('../pages/patient/PatientPages.jsx').then(m => ({ default: m.PatientClinicHome })));
const AnatomyExplorer = L(() => import('../components/anatomy/AnatomyExplorer.jsx'));
const PatientHome = L(() => import('../pages/patient/PatientPages.jsx').then((m) => ({ default: m.PatientHome })));
const PatientProfile = L(() => import('../pages/patient/PatientPages.jsx').then((m) => ({ default: m.PatientProfile })));
const AppointmentsPage = L(() => import('../pages/care/AppointmentsPage.jsx'));
const PatientChartPage = L(() => import('../pages/care/PatientChartPage.jsx'));
const DoctorsPage = L(() => import('../pages/care/DoctorPages.jsx').then((m) => ({ default: m.DoctorsPage })));
const MySchedulePage = L(() => import('../pages/care/DoctorPages.jsx').then((m) => ({ default: m.MySchedulePage })));
const ConsultationRoom = L(() => import('../pages/consult/ConsultationRoom.jsx'));
const ConsultationHistory = L(() => import('../pages/consult/ConsultationHistory.jsx'));
const ConsultationRequests = L(() => import('../pages/doctor/ConsultationRequests.jsx'));
const RecordsPage = L(() => import('../pages/patient/RecordsPage.jsx'));
const AssistantPage = L(() => import('../pages/ai/AiPages.jsx').then((m) => ({ default: m.AssistantPage })));
const AiSettingsPage = L(() => import('../pages/ai/AiPages.jsx').then((m) => ({ default: m.AiSettingsPage })));
const AiOperationsOverview = L(() => import('../pages/ai/AiPages.jsx').then((m) => ({ default: m.AiOperationsOverview })));

const guarded = (permission, element) => <Route element={<RequirePermission permission={permission} />}>{element}</Route>;

/** /account renders inside the layout of whichever portal the user belongs to. */
function AccountShell() {
  const { identity } = useAuth();
  return <PortalLayout portalKey={identity.portal} />;
}

function Home() {
  const { status, identity } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  return <Navigate to={status === 'authenticated' ? portalHome(identity.portal) : '/login'} replace />;
}

function RequirePatientOrganization() {
  const { identity } = useAuth();
  return identity.activeOrganization ? <Outlet /> : <Navigate to="/patient" replace />;
}

function PatientCareAccess({ permission, children }) {
  const { identity, can } = useAuth();
  if (!identity.activeOrganization) return <section className="mx-auto max-w-2xl rounded-2xl border border-line bg-surface p-8 text-center shadow-sm"><h1 className="text-2xl font-semibold">Your care starts here</h1><p className="mt-2 text-sm text-ink-muted">You have not selected a care provider yet. Browse hospitals and clinics and start a booking without a clinic code.</p><Link to="/patient/hospitals" className="mt-5 inline-flex rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white">Find hospitals & clinics</Link></section>;
  return can(permission) ? (children || <Outlet />) : <Forbidden />;
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/install" element={<InstallPage />} />
        <Route path="/emergency" element={<EmergencyPublic />} />
        <Route path="/emergency/live" element={<LiveSosLocation />} />
        <Route path="/emergency/identify" element={<IdentifyEmergency />} />
        <Route path="/clinic/join" element={<ClinicJoinLanding />} />

        <Route element={<PublicOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register/organization" element={<RegisterOrganizationPage />} />
          <Route path="/register/patient" element={<RegisterPatientPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>
        {/* Emailed links must work whether or not someone is signed in */}
        <Route path="/reset-password" element={<ResetPasswordPage mode="reset" />} />
        <Route path="/accept-invite" element={<ResetPasswordPage mode="invite" />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />

        <Route element={<RequireAuth />}>
          <Route element={<AccountShell />}><Route path="/account" element={<AccountPage />} /></Route>

          <Route path="/super-admin" element={<RequirePortal portal="super-admin" />}>
            <Route element={<PortalLayout portalKey="super-admin" />}>
              <Route index element={<SuperAdminDashboard />} />
              <Route path="organizations" element={<RequirePermission permission="platform:organizations:read" />}><Route index element={<OrganizationsPage />} /></Route>
              <Route path="audit-logs" element={<RequirePermission permission="platform:audit:read" />}>
                <Route index element={<AuditLogPage endpoint="/platform/audit-logs" title="Platform audit log" description="Security and administration events across the platform. Patient-data access events are visible only to the organization that owns them." />} />
              </Route>
              <Route path="planned/:slug" element={<PlannedModulePage portalKey="super-admin" />} />
              <Route path="*" element={<Forbidden />} />
            </Route>
          </Route>

          <Route path="/hospital" element={<RequirePortal portal="hospital" />}>
            <Route element={<PortalLayout portalKey="hospital" />}>
              <Route index element={<HospitalDashboard />} />
              <Route path="operations" element={<RequirePermission permission="operations:read" />}><Route index element={<OperationsOverview />} /></Route>
              <Route path="resources" element={<RequirePermission permission="operations:read" />}><Route index element={<ResourcesPage />} /></Route>
              <Route path="feedback" element={<RequirePermission permission="operations:feedback" />}><Route index element={<FeedbackPage staff />} /></Route>
              <Route path="patients" element={<RequirePermission permission="patient:read" />}>
                <Route index element={<PatientsPage chartBase="/hospital/patients" />} />
                <Route path=":patientId" element={<RequirePermission permission="clinical:read" />}><Route index element={<PatientChartPage backTo="/hospital/patients" />} /></Route>
              </Route>
              <Route path="laboratory" element={<RequirePermission permission="lab:read" />}><Route index element={<StaffConnected kind="lab" />} /></Route>
              <Route path="pharmacy" element={<RequirePermission permission="pharmacy:read" />}><Route index element={<StaffConnected kind="pharmacy" />} /></Route>
              <Route path="billing" element={<RequirePermission permission="billing:read" />}><Route index element={<StaffConnected kind="insurance" />} /></Route>
              <Route path="beds" element={<RequirePermission permission="bed:read" />}><Route index element={<StaffConnected kind="beds" />} /></Route>
              <Route path="emergency" element={<RequirePermission permission="emergency:review" />}><Route index element={<StaffEmergency />} /></Route>
              <Route path="transport" element={<RequirePermission permission="emergency:review" />}><Route index element={<StaffTransport />} /></Route>
              <Route path="opd-queue" element={<RequirePermission permission="appointment:read" />}><Route index element={<QueuePage />} /></Route>
              <Route path="appointments" element={<RequirePermission permission="appointment:read" />}><Route index element={<AppointmentsPage variant="staff" />} /></Route>
              <Route path="doctors" element={<RequirePermission permission="appointment:read" />}><Route index element={<DoctorsPage />} /></Route>
              <Route path="team" element={<RequirePermission permission="member:read" />}><Route index element={<TeamPage />} /></Route>
              <Route path="roles" element={<RequirePermission permission="role:read" />}><Route index element={<RolesPage />} /></Route>
              <Route path="audit-logs" element={<RequirePermission permission="audit:read" />}>
                <Route index element={<AuditLogPage endpoint="/audit-logs" includePhi title="Audit log" description="Who did what in your organization, including access to patient records." />} />
              </Route>
              <Route path="settings" element={<RequirePermission permission="organization:update" />}><Route index element={<SettingsPage />} /></Route>
              <Route path="ai-settings" element={<RequirePermission permission="ai:org:manage" />}><Route index element={<AiSettingsPage />} /></Route>
              <Route path="planned/:slug" element={<PlannedModulePage portalKey="hospital" />} />
              <Route path="*" element={<Forbidden />} />
            </Route>
          </Route>

          <Route path="/doctor" element={<RequirePortal portal="doctor" />}>
            <Route element={<PortalLayout portalKey="doctor" />}>
              <Route index element={<DoctorDashboard />} />
              <Route path="operations" element={<RequirePermission permission="operations:read" />}><Route index element={<OperationsOverview />} /></Route>
              <Route path="resources" element={<RequirePermission permission="operations:read" />}><Route index element={<ResourcesPage />} /></Route>
              <Route path="feedback" element={<RequirePermission permission="operations:feedback" />}><Route index element={<FeedbackPage staff />} /></Route>
              <Route path="patients" element={<RequirePermission permission="patient:read" />}>
                <Route index element={<PatientsPage chartBase="/doctor/patients" description="Open a patient to see their chart, add visit notes and prescribe." />} />
                <Route path=":patientId" element={<RequirePermission permission="clinical:read" />}><Route index element={<PatientChartPage backTo="/doctor/patients" />} /></Route>
              </Route>
              <Route path="laboratory" element={<RequirePermission permission="lab:read" />}><Route index element={<StaffConnected kind="lab" />} /></Route>
              <Route path="pharmacy" element={<RequirePermission permission="pharmacy:read" />}><Route index element={<StaffConnected kind="pharmacy" />} /></Route>
              <Route path="billing" element={<RequirePermission permission="billing:read" />}><Route index element={<StaffConnected kind="insurance" />} /></Route>
              <Route path="beds" element={<RequirePermission permission="bed:read" />}><Route index element={<StaffConnected kind="beds" />} /></Route>
              <Route path="emergency" element={<RequirePermission permission="emergency:review" />}><Route index element={<StaffEmergency />} /></Route>
              <Route path="transport" element={<RequirePermission permission="emergency:review" />}><Route index element={<StaffTransport />} /></Route>
              <Route path="opd-queue" element={<RequirePermission permission="appointment:read" />}><Route index element={<QueuePage />} /></Route>
              <Route path="appointments" element={<RequirePermission permission="appointment:read" />}><Route index element={<AppointmentsPage variant="doctor" chartBase="/doctor/patients" />} /></Route>
              <Route path="consultation-requests" element={<RequirePermission permission="appointment:manage" />}><Route index element={<ConsultationRequests />} /></Route>
              <Route path="consultations" element={<RequirePermission permission="clinical:write" />}>
                <Route index element={<ConsultationHistory variant="doctor" />} />
                <Route path=":appointmentId" element={<ConsultationRoom />} />
              </Route>
              <Route path="schedule" element={<RequirePermission permission="appointment:manage" />}><Route index element={<MySchedulePage />} /></Route>
              <Route path="assistant" element={<RequirePermission permission="ai:clinical:use" />}><Route index element={<AssistantPage persona="doctor" />} /></Route>
              <Route path="ai-settings" element={<RequirePermission permission="ai:org:manage" />}><Route index element={<AiSettingsPage />} /></Route>
              <Route path="team" element={<RequirePermission permission="member:read" />}><Route index element={<TeamPage />} /></Route>
              <Route path="roles" element={<RequirePermission permission="role:read" />}><Route index element={<RolesPage />} /></Route>
              <Route path="audit-logs" element={<RequirePermission permission="audit:read" />}>
                <Route index element={<AuditLogPage endpoint="/audit-logs" includePhi title="Audit log" description="Who did what in your clinic, including access to patient records." />} />
              </Route>
              <Route path="settings" element={<RequirePermission permission="organization:update" />}><Route index element={<SettingsPage />} /></Route>
              <Route path="planned/:slug" element={<PlannedModulePage portalKey="doctor" />} />
              <Route path="*" element={<Forbidden />} />
            </Route>
          </Route>

          <Route path="/patient" element={<RequirePortal portal="patient" />}>
            <Route element={<PortalLayout portalKey="patient" />}>
              <Route index element={<PatientHome />} />
              <Route path="anatomy" element={<AnatomyExplorer />} />
              <Route path="emergency" element={<PatientEmergency />} />
              <Route path="hospitals" element={<CareDirectory />} />
              <Route path="my-care" element={<PatientClinicHome />} />
              <Route path="appointments" element={<PatientCareAccess permission="self:appointments:manage"><AppointmentsPage variant="patient" /></PatientCareAccess>} />
              <Route path="consultations" element={<PatientCareAccess permission="self:appointments:manage" />}>
                <Route index element={<ConsultationHistory variant="patient" />} />
                <Route path=":appointmentId" element={<ConsultationRoom />} />
              </Route>
              <Route path="records" element={<RecordsPage />} />
              <Route path="profile" element={<PatientCareAccess permission="self:profile:read"><PatientProfile /></PatientCareAccess>} />
              <Route element={<RequirePatientOrganization />}>
                <Route path="transport" element={<RequirePermission permission="self:records:read" />}><Route index element={<PatientTransport />} /></Route>
                <Route path="feedback" element={<RequirePermission permission="self:records:read" />}><Route index element={<FeedbackPage />} /></Route>
                <Route path="notifications" element={<RequirePermission permission="self:records:read" />}><Route index element={<NotificationsPage />} /></Route>
                <Route path="family-safety" element={<RequirePermission permission="self:records:read" />}><Route index element={<FamilySafetyPage />} /></Route>
                <Route path="preventive" element={<RequirePermission permission="self:records:read" />}><Route index element={<PreventivePage />} /></Route>
                <Route path="connected" element={<RequirePermission permission="self:records:read" />}><Route index element={<PatientConnected />} /></Route>
                <Route path="payments" element={<RequirePermission permission="self:records:read" />}><Route index element={<PatientPayments />} /></Route>
                <Route path="care-plan" element={<RequirePermission permission="self:records:read" />}><Route index element={<PatientCarePlan />} /></Route>
                <Route path="assistant" element={<RequirePermission permission="self:ai:use" />}><Route index element={<AssistantPage persona="patient" />} /></Route>
              </Route>
              <Route path="planned/:slug" element={<PlannedModulePage portalKey="patient" />} />
              <Route path="*" element={<Forbidden />} />
            </Route>
          </Route>

          <Route path="/ai-operations" element={<RequirePortal portal="ai-operations" />}>
            <Route element={<PortalLayout portalKey="ai-operations" />}>
              <Route element={<RequirePermission permission="ai:platform:read" />}>
                <Route index element={<AiOperationsOverview />} />
              </Route>
              <Route path="planned/:slug" element={<PlannedModulePage portalKey="ai-operations" />} />
              <Route path="*" element={<Forbidden />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
