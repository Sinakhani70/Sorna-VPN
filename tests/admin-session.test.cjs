const {test}=require('node:test');
const assert=require('node:assert/strict');
const {adminSession}=require('../desktop/admin-session.cjs');
test('desktop admin rejects wrong credentials, requires a live session, and invalidates logout and expiry',async()=>{
  const requests=[];let valid=true,closed=0;
  const ssh={connect:async()=>({end(){closed++;}}),exec:async(_c,_command,input)=>{
    const request=JSON.parse(input);requests.push(request);
    if(request.path==='/api/login')return JSON.stringify(request.body.password==='correct'?{ok:true,cookie:'sorna_session=valid_token'}:{ok:false,status:401});
    return JSON.stringify({ok:valid});
  }};
  const session=adminSession(ssh,()=>true),target={ip:'server'};
  await assert.rejects(session.require(),/Sign in/);
  await assert.rejects(session.login(target,'admin','wrong'),/authentication failed/);
  await assert.rejects(session.require(),/Sign in/);
  await session.login(target,'admin','correct');await session.require();
  assert.equal(requests.at(-1).cookie,'sorna_session=valid_token');
  valid=false;await assert.rejects(session.require(),/expired/);await assert.rejects(session.require(),/Sign in/);
  valid=true;await session.login(target,'admin','correct');await session.logout();await assert.rejects(session.require(),/Sign in/);
  assert.equal(requests.at(-1).path,'/api/logout');assert.equal(closed,requests.length);
});
