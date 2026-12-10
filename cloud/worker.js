'use strict';
// One account's Graphite: the ordinary server (server.js) on its own vault, in web mode, on a free local port.
// cloud.js starts it and passes requests through; it tells cloud.js its port once it is listening.
process.env.GRAPHITE_CLOUD = '1';
process.env.NO_OPEN = '1';
const server = require('../server');

server.start({ vault: process.argv[2], port: 0 })
  .then(port => process.send({ port }))
  .catch(error => { console.error(error); process.exit(1); });
