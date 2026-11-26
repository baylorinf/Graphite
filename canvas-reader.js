'use strict';
const { calendarResource } = require('./canvas-calendar');

const error = (status, message) => Object.assign(new Error(message), {status});

// A calendar occurrence, including a date override, keeps its own date. Titles are not identifiers.
function readerTarget(state, request) {
  const entries = state.calendar?.events || [];
  let event;
  if (request.eventId != null) {
    event = entries.find(entry => entry.id === request.eventId);
    if (!event) throw error(404, '这条日程已从当前日历移除，请刷新列表。');
  }
  const resource = calendarResource(event ? event.url : request.url);
  if (!event && !resource.url) throw error(400, '无效的 Canvas 地址。');
  if (!event && resource.assignmentId) {
    const matching = entries.filter(entry => entry.url === resource.url);
    if (matching.length === 1) event = matching[0];
  }
  const course = state.snapshot?.courses?.find(c => String(c.id) === resource.courseId);
  const assignment = resource.assignmentId && course?.assignments?.find(a => String(a.id) === resource.assignmentId);
  const date = event?.startAt || assignment?.dueAt || null;
  const cached = assignment?.locked ? null : cachedPage(resource, assignment, event, date);
  const calendarOnly = event && (!resource.url || /^\/calendar(?:\/|$)/.test(new URL(resource.url).pathname));
  return { resource, cached, date, calendarOnly, locked: !!assignment?.locked };
}

function cachedPage(resource, assignment, event, dueAt) {
  const hasInstructions = item => !!item?.description?.trim() || !!item?.attachments?.length || !!item?.mediaUrl;
  const useAssignment = hasInstructions(assignment) || (assignment && !hasInstructions(event));
  const item = useAssignment ? assignment : event;
  if (!item) return null;
  return { ...resource, dueAt, title: item.title || '', text: item.description || '',
    ...(item.parts ? {parts:item.parts} : {}), ...(item.mediaUrl ? {mediaUrl:item.mediaUrl} : {}),
    attachments: item.attachments || [], source: useAssignment ? 'snapshot' : 'calendar' };
}

module.exports = { readerTarget };
