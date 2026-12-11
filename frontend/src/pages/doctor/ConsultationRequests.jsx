import { Card, PageHeader } from '../../components/ui/index.js';
import { RequestsList } from '../../components/consult/RequestsList.jsx';

export default function ConsultationRequests() {
  return (
    <>
      <PageHeader title="Consultation requests" description="Patients who booked and paid for a chat or video consultation. Accept to confirm the appointment, or decline to refund them." />
      <Card><RequestsList /></Card>
    </>
  );
}
