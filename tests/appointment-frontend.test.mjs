import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';

const source=fs.readFileSync(new URL('../assets/appointment.js',import.meta.url),'utf8');
const ids=['appointment-form','appointment-fields','dealership-name','appointment-phone','appointment-email','appointment-website','appointment-submit','appointment-status','appointment-config-retry','appointment-success','appointment-success-title'];
function node(){return {value:'',hidden:false,disabled:false,textContent:'',dataset:{},listeners:{},attributes:{},addEventListener(type,listener){this.listeners[type]=listener;},setCustomValidity(value){this.validityMessage=value;},reportValidity(){return true;},setAttribute(name,value){this.attributes[name]=value;},removeAttribute(name){delete this.attributes[name];},focus(){this.focused=true;}};}
function fixture({badConfig=false}={}){
  const nodes=Object.fromEntries(ids.map(id=>[id,node()]));
  nodes['appointment-success-message']={...node(),textContent:'Original confirmation'};
  nodes['appointment-submit'].disabled=true; nodes['appointment-success'].hidden=true;
  Object.assign(nodes['dealership-name'],{value:'Example Motors'});
  Object.assign(nodes['appointment-phone'],{value:'+1 555 010 0123'});
  Object.assign(nodes['appointment-email'],{value:'team@example.com'});
  nodes['appointment-form'].reportValidity=()=>!['dealership-name','appointment-phone','appointment-email'].some(id=>nodes[id].validityMessage);
  const posts=[]; const replies=[];
  const fetch=async (url,options)=>{
    if(url==='/assets/appointment-config.json')return {ok:!badConfig,json:async()=>({endpoint:'https://example.invalid/appointment',anonKey:'public-preview-key'})};
    assert.equal(url,'https://example.invalid/appointment');
    posts.push({...options,payload:JSON.parse(options.body)});
    const reply=replies.shift();
    if(reply instanceof Error)throw reply;
    return {status:reply.status,ok:reply.status>=200&&reply.status<300,json:async()=>reply.body};
  };
  vm.runInNewContext(source,{document:{getElementById:id=>nodes[id]},fetch,URL,AbortController,setTimeout,clearTimeout,crypto:{randomUUID}});
  return {nodes,posts,replies,submit:()=>nodes['appointment-form'].listeners.submit({preventDefault(){}})};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const f=fixture(); await tick();
assert.equal(f.nodes['appointment-submit'].disabled,false);
f.replies.push(new Error('simulated lost response')); await f.submit();
assert.match(f.nodes['appointment-status'].textContent,/email support@dailyworkflows\.ai/);
assert.equal(f.nodes['appointment-form'].hidden,false);
assert.equal(f.nodes['dealership-name'].value,'Example Motors');
assert.equal(f.nodes['appointment-submit'].disabled,false);
f.replies.push({status:200,body:{ok:false}}); await f.submit();
assert.equal(f.nodes['appointment-success'].hidden,true);
assert.equal(f.posts[0].payload.requestId,f.posts[1].payload.requestId);
f.nodes['appointment-phone'].value='+1 555 010 0456';
f.nodes['appointment-fields'].listeners.input();
f.replies.push({status:200,body:{ok:true}}); await f.submit();
assert.notEqual(f.posts[1].payload.requestId,f.posts[2].payload.requestId);
assert.equal(f.nodes['appointment-form'].hidden,true);
assert.equal(f.nodes['appointment-success'].hidden,false);
assert.equal(f.nodes['appointment-success-title'].focused,true);
assert.equal(f.nodes['appointment-success-message'].textContent,'Original confirmation');
for(const post of f.posts){assert.equal(post.method,'POST');assert.equal(post.credentials,'omit');assert.equal(post.headers.Authorization,'Bearer public-preview-key');assert.equal(post.headers.apikey,'public-preview-key');assert.deepEqual(Object.keys(post.payload).sort(),['dealershipName','email','phone','requestId','website']);}
const unavailable=fixture({badConfig:true}); await tick();
assert.equal(unavailable.nodes['appointment-submit'].disabled,true);
assert.equal(unavailable.nodes['appointment-config-retry'].hidden,false);
assert.equal(unavailable.posts.length,0);
assert.match(unavailable.nodes['appointment-status'].textContent,/email support@dailyworkflows\.ai/);
assert.equal(f.posts[0].payload.phone,'+1 555 010 0123');
const invalid=fixture(); await tick();
invalid.nodes['appointment-phone'].value='123'; await invalid.submit();
assert.equal(invalid.posts.length,0);
invalid.nodes['appointment-phone'].value='1'.repeat(21); await invalid.submit();
assert.equal(invalid.posts.length,0);
invalid.nodes['appointment-phone'].value='+1 (555) 010-0123 x42';
invalid.nodes['appointment-fields'].listeners.input();
invalid.replies.push({status:200,body:{ok:true}}); await invalid.submit();
assert.equal(invalid.posts.length,1);
assert.equal(invalid.nodes['appointment-success'].hidden,false);
console.log('Passed mocked checks: configuration gating, retained input, stable retry ID, edited-data ID reset, strict confirmation, success focus, headers, unavailable-form fallback, 7–20 phone digits, and formatted extension acceptance. No network requests were made.');

test('appointment timeout can be retried with the same ID, then saved 202 stops retries', async () => {
  const f=fixture(); await tick();
  f.replies.push(Object.assign(new Error('timeout'),{name:'AbortError'}));
  await f.submit();
  assert.match(f.nodes['appointment-status'].textContent,/confirmed in time/);
  assert.equal(f.nodes['appointment-form'].hidden,false);
  assert.equal(f.nodes['appointment-submit'].disabled,false);
  f.replies.push({status:202,body:{ok:false}});
  await f.submit();
  assert.equal(f.nodes['appointment-success'].hidden,true);
  f.replies.push({status:202,body:{ok:true}});
  await f.submit();
  assert.equal(f.nodes['appointment-form'].hidden,true);
  assert.equal(f.nodes['appointment-success'].hidden,false);
  assert.equal(f.nodes['appointment-success-title'].focused,true);
  const message=f.nodes['appointment-success-message'].textContent;
  assert.match(message,/request is saved.*email may be delayed.*no need to submit again.*support@dailyworkflows\.ai/i);
  assert.doesNotMatch(message,/Example Motors|team@example|555|appointment is (?:confirmed|scheduled)/i);
  await f.submit();
  assert.equal(f.posts.length,3);
  assert.equal(new Set(f.posts.map(p=>p.body)).size,1);
});

test('appointment 202 also replaces the earlier cached confirmation paragraph', async () => {
  const f=fixture(); await tick();
  const paragraph=f.nodes['appointment-success-message'];
  delete f.nodes['appointment-success-message'];
  f.nodes['appointment-success'].querySelector=selector=>selector==='p' ? paragraph : null;
  f.replies.push({status:202,body:{ok:true}});
  await f.submit();
  assert.match(paragraph.textContent,/email may be delayed/i);
  assert.equal(f.nodes['appointment-success'].hidden,false);
});
