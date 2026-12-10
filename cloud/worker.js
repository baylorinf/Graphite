'use strict';
// One account's Graphite: the ordinary server (server.js) on its own vault, in web mode, on a free local port.
// cloud.js starts it and passes requests through; it tells cloud.js its port once it is listening.
process.env.GRAPHITE_CLOUD = '1';
process.env.NO_OPEN = '1';
const path = require('path');
const server = require('../server');
const { createCanvasStore } = require('./canvas-store');

// Canvas signs in with an access token the student makes in Canvas (no school window on a server); its state is
// kept encrypted in this account's home folder.
const canvasOptions = process.env.GRAPHITE_CANVAS_KEY
  ? { tokenLogin: true, storage: createCanvasStore(path.join(process.env.HOME, 'canvas.enc'), process.env.GRAPHITE_CANVAS_KEY) }
  : { tokenLogin: true };

server.start({ vault: process.argv[2], port: 0, canvasOptions })
  .then(port => process.send({ port }))
  .catch(error => { console.error(error); process.exit(1); });
