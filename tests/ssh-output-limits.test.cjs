const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {exec}=require('../desktop/ssh.cjs');
function fixture(){
  const stream=new EventEmitter();stream.stderr=new EventEmitter();
  const signals=[];let closed=0;
  stream.signal=value=>signals.push(value);
  stream.close=()=>{closed++;stream.emit('close',null);};
  stream.end=()=>{};
  return {stream,signals,get closed(){return closed;},conn:{exec(command,cb){cb(null,stream);}}};
}
test('excess remote output requests termination and rejects without late callbacks',async()=>{
  const f=fixture();const lines=[];
  const result=exec(f.conn,'test','',line=>lines.push(line));
  f.stream.emit('data',Buffer.alloc(4*1024*1024+1,65));
  await assert.rejects(result,/output exceeded limit/);
  assert.deepEqual(f.signals,['TERM']);assert.equal(f.closed,1);
  f.stream.emit('data',Buffer.from('late\n'));
  assert.deepEqual(lines,[]);
});
test('line callback failure terminates remote command and rejects',async()=>{
  const f=fixture();const result=exec(f.conn,'test','',()=>{throw Error('Invalid progress event');});
  f.stream.emit('data',Buffer.from('event\n'));
  await assert.rejects(result,/Invalid progress event/);
  assert.deepEqual(f.signals,['TERM']);assert.equal(f.closed,1);
});
test('normal remote output and final partial line remain available',async()=>{
  const f=fixture();const lines=[];const result=exec(f.conn,'test','',line=>lines.push(line));
  f.stream.emit('data',Buffer.from('first\nlast'));f.stream.emit('close',0);
  assert.equal(await result,'first\nlast');assert.deepEqual(lines,['first','last']);assert.equal(f.closed,0);
});
test('UTF-8 installation events split inside Persian characters remain intact',async()=>{
  const f=fixture();const lines=[];const result=exec(f.conn,'test','',line=>lines.push(JSON.parse(line)));
  const event={id:'upgrade',title:'به‌روزرسانی اوبونتو',status:'completed'};
  const raw=Buffer.from(JSON.stringify(event)+'\n');
  for(const byte of raw)f.stream.emit('data',Buffer.from([byte]));
  f.stream.emit('close',0);
  assert.equal(await result,raw.toString('utf8'));
  assert.deepEqual(lines,[event]);
});
test('UTF-8 error details split between chunks remain readable',async()=>{
  const f=fixture();const result=exec(f.conn,'test');
  const message='نصب ناموفق بود';
  for(const byte of Buffer.from(message))f.stream.stderr.emit('data',Buffer.from([byte]));
  f.stream.emit('close',1);
  await assert.rejects(result,error=>error.message.includes(message));
});
