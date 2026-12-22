// Tiny in-memory MQTT 3.1.1 broker for Playwright's routeWebSocket (QoS 0, retain, will).
const subs = new Set(); const retained = new Map();
const match = (f, t) => { const a=f.split('/'), b=t.split('/'); for (let i=0;i<a.length;i++){ if(a[i]==='#')return true; if(a[i]!=='+'&&a[i]!==b[i])return false;} return a.length===b.length; };
const str = (s) => { const b=Buffer.from(s); return Buffer.concat([Buffer.from([b.length>>8,b.length&255]),b]); };
const pkt = (type, body) => { const head=[type]; let x=body.length; do{let byte=x%128;x=Math.floor(x/128);if(x>0)byte|=128;head.push(byte);}while(x>0); return Buffer.concat([Buffer.from(head),body]); };
const pub = (topic, payload, retain) => { if (global.__drop && global.__drop(topic, payload.toString())) return; if (retain) payload.length ? retained.set(topic,payload) : retained.delete(topic); for (const s of subs) if (match(s.filter, topic)) s.c.send(pkt(0x30, Buffer.concat([str(topic), payload]))); };
async function attach(ctx) {
  await ctx.routeWebSocket(/broker\.(hivemq|emqx)/, (ws) => {
    const c = { send: (b) => { try { ws.send(b); } catch {} }, will: null, buf: Buffer.alloc(0), ok: true };
    ws.onMessage((m) => {
      c.buf = Buffer.concat([c.buf, Buffer.isBuffer(m) ? m : Buffer.from(m)]);
      while (c.buf.length >= 2) {
        let len=0, mul=1, i=1, done=false;
        while (i < c.buf.length && i < 5) { const byte=c.buf[i++]; len += (byte&127)*mul; mul*=128; if(!(byte&128)){done=true;break;} }
        if (!done || c.buf.length < i+len) break;
        const first=c.buf[0], body=c.buf.subarray(i,i+len); c.buf=c.buf.subarray(i+len);
        const type=first>>4;
        if (type===1) { const flags=body[7]; let at=10; const idl=body.readUInt16BE(at); at+=2+idl; if (flags&4){ const tl=body.readUInt16BE(at); const topic=body.subarray(at+2,at+2+tl).toString(); at+=2+tl; const pl=body.readUInt16BE(at); c.will={topic,payload:Buffer.from(body.subarray(at+2,at+2+pl)),retain:!!(flags&0x20)}; } c.send(Buffer.from([0x20,2,0,0])); }
        else if (type===8) { const id=body.readUInt16BE(0); let at=2; const codes=[]; while(at<body.length){ const tl=body.readUInt16BE(at); const filter=body.subarray(at+2,at+2+tl).toString(); at+=3+tl; subs.add({c,filter}); codes.push(0); for (const [t,p] of retained) if (match(filter,t)) c.send(pkt(0x31, Buffer.concat([str(t),p]))); } c.send(pkt(0x90, Buffer.from([id>>8,id&255,...codes]))); }
        else if (type===3) { const tl=body.readUInt16BE(0); const topic=body.subarray(2,2+tl).toString(); const qos=(first>>1)&3; pub(topic, Buffer.from(body.subarray(2+tl+(qos?2:0))), !!(first&1)); }
        else if (type===12) c.send(Buffer.from([0xd0,0]));
        else if (type===14) { c.will=null; }
      }
    });
    ws.onClose(() => { for (const s of [...subs]) if (s.c===c) subs.delete(s); if (c.will) pub(c.will.topic, c.will.payload, c.will.retain); });
  });
}
module.exports = { attach, pub: (t, s, r) => pub(t, Buffer.from(s), r) };
