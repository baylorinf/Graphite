'use strict';
require('./isolate.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const project = process.env.GRAPHITE_TEST_APP || path.resolve(__dirname, '..');
const { createCanvasService } = require(path.join(project, 'canvas-service'));
const { parseCalendar } = require(path.join(project, 'canvas-calendar'));

const site = 'https://oc.sjtu.edu.cn';
const wrapper = site + '/calendar?include_contexts=course_12&month=11&year=2026#assignment_34';
const canonical = site + '/courses/12/assignments/34';
const due = '2026-11-27T08:00:00.000Z';
const entry = { id: 'event-assignment-999/' + due, url: wrapper, title: 'Weekly task [Course A]', startAt: due };
const saved = { id: '34', title: 'Weekly task', description: 'Read sections three and four.', attachments: [{id:'76', name:'Questions.pdf'}] };
const course = { id: '12', name: 'Course A', assignments: [saved], files: [] };
const initial = { portalSyncEnabled: true, webVerified: true, webSessionId:'session-A',
  snapshot: { webIdentity: '17', courses: [course] }, calendar: { events: [entry] } };
function reader(state = initial, desktop = {}, schoolFetch) {
  const service = createCanvasService({storage:{load: async () => structuredClone(state), save: async () => {}},
    desktop, migrate:false, autoPullMs:0, fetch:schoolFetch });
  return {status:() => service.handle('GET','status'), read:body => service.handle('POST','read',body),
    act:(name, body) => service.handle('POST',name,body)};
}
const fail = status => Object.assign(new Error('Resource is unavailable'), {status});
const denied = status => error => error.status === status;

test('an existing subscription routes its calendar link to the real assignment, even before the next sync', async () => {
  const visits = [];
  const s = reader(initial, {readWeb:async url => {visits.push(url); return {title:'Live task',html:'<p>Updated exercises</p>'};}});
  const status = await s.status();
  assert.equal(status.connected,true);
  assert.equal(status.calendar.events[0].url,canonical);
  assert.equal(status.calendar.events[0].assignmentId,'34'); // A feed UID may refer to an override, not the assignment itself.
  const live = await s.read({eventId:entry.id, url:wrapper});
  assert.deepEqual(visits,[canonical]);
  assert.equal(live.text,'Updated exercises');
  assert.equal(live.courseId,'12'); assert.equal(live.assignmentId,'34');
  assert.equal(live.dueAt,due); assert.equal(live.source,'live');
});

test('a calendar link with an exact assignment uses the same route for an API connection', async () => {
  const paths = [];
  const state = {...initial, portalSyncEnabled:false, auth:{accessToken:'fixture',userId:'17'},accountId:'17'};
  const s = reader(state, {}, async url => {paths.push(new URL(url).pathname);return Response.json({id:34,name:'Task',description:'<p>From the API</p>'});});
  for (const url of [wrapper,site+'/calendar?event_id=assignment_34&include_contexts=course_12',canonical]) {
    assert.equal((await s.read({url})).text,'From the API');
  }
  assert.deepEqual(paths,Array(3).fill('/api/v1/courses/12/assignments/34'));
});

test('an expired session or an unavailable page can still show the already-synced assignment and attachments', async () => {
  for (const connected of [false,true]) {
    const s=reader({...initial, webVerified:connected},{readWeb:async()=>{throw fail(503);}});
    const page=await s.read({url:wrapper});
    assert.equal(page.source,'snapshot'); assert.equal(page.text,saved.description); assert.equal(page.attachments[0].id,'76');
  }
});

test('calendar-only details preserve the selected occurrence, including entries with no course link', async () => {
  const calendar = {events:[{...entry,description:'Bring a ruler.'},{id:'event-no-url',url:'',title:'Workshop',startAt:due,description:'Meet outside.'}]};
  const s=reader({calendar});
  for(const [event,expected] of [[calendar.events[0],'Bring a ruler.'],[calendar.events[1],'Meet outside.']]){
    const page=await s.read({eventId:event.id});
    assert.equal(page.text,expected);assert.equal(page.source,'calendar');assert.equal(page.dueAt,due);
  }
  // A removed item cannot be selected using an arbitrary replacement URL.
  await assert.rejects(s.read({eventId:'missing',url:canonical}),denied(404));
});

test('a feed selection uses its stored link, even when the request specifies another resource',async()=>{
  const seen=[];
  const s=reader(initial,{readWeb:async u=>{seen.push(u);return {title:'Task',html:'<p>Visible</p>'};}});
  await s.read({eventId:entry.id,url:site+'/courses/87/assignments/9'});
  assert.deepEqual(seen,[canonical]);
});

test('a scoped denial or removed assignment never falls back to the earlier body', async () => {
  for(const status of [403,404,410]){
    let reply=status;
    const s=reader(initial,{readWeb:async()=>{if(reply)throw fail(reply);return {title:'Open',html:'<p>Available again</p>'};}});
    await assert.rejects(s.read({eventId:entry.id}),denied(status));
    assert.equal((await s.status()).connected,true);
    reply=503;
    await assert.rejects(s.read({eventId:entry.id}),denied(status));
    reply=0;
    assert.equal((await s.read({eventId:entry.id})).text,'Available again');
  }
});

test('a school login redirect reconciles the status, while a transient read keeps the connection', async () => {
  for(const status of [401,503]){
    const s=reader(initial,{readWeb:async()=>{throw fail(status);}});
    assert.equal((await s.read({eventId:entry.id})).text,saved.description);
    assert.equal((await s.status()).connected,status!==401);
  }
});

test('an incomplete course page during background sync does not log a verified account out', async () => {
  const { readCourses } = require(path.join(project,'electron/canvas-web'));
  const s = reader(initial, {syncWeb: () => readCourses(async () => ({logged:false,busy:true}))});
  await assert.rejects(s.act('sync'), denied(503));
  assert.equal((await s.status()).connected,true);
  assert.equal((await s.read({eventId:entry.id})).text,saved.description);
});

test('two deadline overrides for one assignment retain their own dates without setting a false common deadline', async () => {
  const second = '2026-11-28T08:00:00.000Z';
  const events = [due,second].flatMap((d,i)=>['BEGIN:VEVENT','UID:event-assignment-'+(50+i),
    'DTSTAMP:20261101T000000Z','DTSTART:'+d.replace(/[-:]/g,'').replace('.000',''), 'SUMMARY:Weekly task',
    'URL:'+wrapper,'END:VEVENT']);
  const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fixture//EN',...events,'END:VCALENDAR'].join('\r\n');
  const state = {...initial,user:'Student A'};
  const desktop = {syncWeb:async()=>({user:state.user,syncedAt:new Date().toISOString(),
    snapshot:{...structuredClone(state.snapshot),warnings:[]},feed:site+'/feeds/calendars/user_fixture.ics'})};
  const s=reader(state,desktop,async()=>new Response(ics));
  const status=await s.act('sync');
  assert.equal(status.snapshot.courses[0].assignments[0].dueAt,undefined);
  const rows=status.calendar.events;
  assert.deepEqual(rows.map(x=>x.startAt),[due,second]);
  for (const event of rows) assert.equal((await s.read({eventId:event.id})).dueAt,event.startAt);
});

test('no previous account details appear after disconnect or during identity verification', async () => {
  let started, resume;
  const began=new Promise(r=>{started=r;});
  const delayed=new Promise(r=>{resume=r;});
  const s=reader(initial,{readWeb:async()=>{started();await delayed;return {html:'Private text'};},clearSession:async()=>{}});
  const page=s.read({url:canonical});
  await began; await s.act('disconnect'); resume();
  await assert.rejects(page,denied(409));
  const pending=reader({...initial,webReconnect:true});
  await assert.rejects(pending.read({eventId:entry.id}),denied(401));
});

test('calendar subscription retains plain instructions, line breaks and same-course files with its canonical URL', () => {
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fixture//EN','BEGIN:VEVENT','UID:event-assignment-999',
    'DTSTART:20261127T080000Z','DTSTAMP:20261101T000000Z','SUMMARY:Weekly task','URL:'+wrapper,
    'DESCRIPTION:Read section 3.\\nBring your work.',
    'X-ALT-DESC;FMTTYPE=text/html:<p>Read section 3.</p><a href="/courses/12/files/76">Sheet</a>',
    'END:VEVENT','END:VCALENDAR'].join('\r\n');
  const [row]=parseCalendar(ics,Date.UTC(2026,10,25));
  assert.equal(row.url,canonical); assert.equal(row.description,'Read section 3.\nBring your work.');
  assert.deepEqual(row.attachments.map(f=>f.id),['76']);
});

test('ambiguous, cross-origin, and unrelated calendar links never select a different course assignment', async () => {
  const urls=[
    wrapper.replace('course_12','course_12,course_99'),wrapper.replace('course_12','group_12'),
    wrapper.replace('#assignment_34','&event_id=assignment_66#assignment_34'),
    wrapper.replace('#assignment_34','#calendar_event_34'),
    wrapper.replace(site,'https://unrelated.example.org'),
  ];
  for(const url of urls){
    const s=reader({calendar:{events:[{...entry,url,description:'Event summary'}]}});
    const page=await s.read({eventId:entry.id});
    assert.equal(page.assignmentId??null,null);assert.equal(page.text,'Event summary');
    if(url.includes('unrelated.example'))assert.ok(!page.url);
  }
});
