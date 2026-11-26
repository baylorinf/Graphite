'use strict';
// The course portal publishes both compact and hyphenated player IDs. Store a stable player page, never a transient stream or login URL.
function playerUrl(raw) {
  try {
    const u=new URL(raw);
    if(u.origin==='https://vshare.sjtu.edu.cn' && !u.username && !u.password &&
       /^\/play\/(?:[a-f\d]{32}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})\/?$/i.test(u.pathname))
      return u.origin+u.pathname.replace(/\/$/,'');
  } catch {}
  return null;
}
module.exports={playerUrl};
