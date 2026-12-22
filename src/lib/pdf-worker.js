const { parentPort, workerData } = require('node:worker_threads');
const ops = require('./pdf-ops');

ops[workerData.op](workerData.args).then(
  (value) => parentPort.postMessage({ ok: true, value }),
  (e) => parentPort.postMessage({ ok: false, code: e.code, message: e.message }),
);
