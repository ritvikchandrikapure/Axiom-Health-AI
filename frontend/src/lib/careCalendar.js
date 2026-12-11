const stamp = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Keep calendar exports generic; third-party calendar apps may sync events to the cloud.
export function calendarFile(appointment, now = new Date()) {
  if (!/^[a-f0-9]{24}$/i.test(appointment.id)) throw new Error('Invalid appointment reference');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AXIOM HealthAI//Care Journey//EN','BEGIN:VEVENT',`UID:${appointment.id}@axiom-healthai`,`DTSTAMP:${stamp(now)}`,`DTSTART:${stamp(appointment.start)}`,`DTEND:${stamp(appointment.end)}`,'SUMMARY:Appointment','DESCRIPTION:Open AXIOM HealthAI for current details.','BEGIN:VALARM','TRIGGER:-PT1H','ACTION:DISPLAY','DESCRIPTION:Appointment reminder','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
