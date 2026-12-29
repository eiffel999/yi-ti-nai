import test from 'node:test';
import assert from 'node:assert/strict';
import { Net } from '../client/net.js';

test('上一条连接迟到的消息和关闭事件不会覆盖新座位或停止心跳', t => {
  const original = globalThis.WebSocket;
  const closed = [];
  const client = new Net(null, { close: code => closed.push(code) });
  globalThis.WebSocket = class {
    readyState = 0;
    sent = [];
    send(raw) { this.sent.push(JSON.parse(raw)); }
    close() { this.readyState = 2; }
    opened() { this.readyState = 1; this.onopen(); }
    message(obj) { this.onmessage({data: JSON.stringify(obj)}); }
  };
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  t.after(() => { client.close(); globalThis.WebSocket = original; });
  client.connect('ws://test', {name:'A'});
  const first = client.ws;
  first.opened();
  client.lose();
  client.connect('ws://test', {name:'A'});
  const second = client.ws;
  second.opened();
  second.message({t:'hi',slot:2});
  first.message({t:'hi',slot:0});
  first.onclose({code:1006});
  assert.equal(client.slot,2);
  assert.deepEqual(closed,[4002]);
  t.mock.timers.tick(2100);
  assert.deepEqual(second.sent.map(m=>m.t),['join','ping','ping','ping']);
  second.onclose({code:1006});
  t.mock.timers.tick(5000);
  assert.equal(second.sent.length,4);
  assert.deepEqual(closed,[4002,1006]);
});
