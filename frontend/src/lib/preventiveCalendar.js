const stamp=value=>new Date(value).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
export function preventiveCalendar(task,now=new Date()){
 if(!/^[a-f0-9]{24}$/i.test(task.id)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(task.dueDate)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(task.time))throw new Error('Invalid reminder');
 const start=new Date(`${task.dueDate}T${task.time}:00+05:30`);
 if(!Number.isFinite(+start)||start<=now||task.status!=='active')throw new Error('Calendar export is only available for future reminders');
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AXIOM HealthAI//Preventive//EN','BEGIN:VEVENT',`UID:preventive-${task.id}@axiom-healthai`,`DTSTAMP:${stamp(now)}`,`DTSTART:${stamp(start)}`,`DTEND:${stamp(+start+300000)}`,'SUMMARY:Health reminder','DESCRIPTION:Open AXIOM HealthAI for current details.','BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Health reminder','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}
