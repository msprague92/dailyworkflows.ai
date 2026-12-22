import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
const source=fs.readFileSync(new URL('../assets/free-audit.js',import.meta.url),'utf8');
const endpoint='https://vdwbyntwemdhfnellfxo.supabase.co/functions/v1/website-free-audit';
const ids=['audit-form','audit-fields','audit-dealer-website','audit-location','audit-email','audit-website','audit-submit','audit-status','audit-config-retry','audit-success','audit-success-title'];
function node(){return {value:'',hidden:false,disabled:false,textContent:'',dataset:{},listeners:{},attributes:{},addEventListener(type,listener){this.listeners[type]=listener;},setCustomValidity(value){this.validityMessage=value;},setAttribute(name,value){this.attributes[name]=value;},removeAttribute(name){delete this.attributes[name];},focus(){this.focused=true;}};}
function fixture({badConfig=false,configEndpoint=endpoint}={}){
 const nodes=Object.fromEntries(ids.map(id=>[id,node()]));
 nodes['audit-success-message']={...node(),textContent:'Original confirmation'};
 nodes['audit-submit'].disabled=true;nodes['audit-success'].hidden=true;
 nodes['audit-dealer-website'].value='https://dealer.example.com/';nodes['audit-location'].value='Charleston, SC';nodes['audit-email'].value='team@example.invalid';
 nodes['audit-form'].reportValidity=()=>!['audit-dealer-website','audit-location','audit-email'].some(id=>nodes[id].validityMessage);
 const posts=[],replies=[];
 const fetch=async(url,options)=>{
  if(url==='/assets/free-audit-config.json')return {ok:!badConfig,json:async()=>({endpoint:configEndpoint,anonKey:'public-preview-key'})};
  assert.equal(url,endpoint);posts.push({...options,payload:JSON.parse(options.body)});
  const reply=replies.shift();if(reply instanceof Error)throw reply;
  return {status:reply.status,ok:reply.status>=200&&reply.status<300,json:async()=>reply.body};
 };
 vm.runInNewContext(source,{document:{getElementById:id=>nodes[id]},fetch,URL,AbortController,setTimeout,clearTimeout,crypto:{randomUUID}});
 return {nodes,posts,replies,submit:()=>nodes['audit-form'].listeners.submit({preventDefault(){}})};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('lost/rejected responses preserve fields and UUID; saved202 focuses success',async()=>{
 const f=fixture();await tick();assert.equal(f.nodes['audit-submit'].disabled,false);
 f.replies.push(new Error('lost'));await f.submit();assert.equal(f.nodes['audit-form'].hidden,false);assert.equal(f.nodes['audit-dealer-website'].value,'https://dealer.example.com/');
 assert.match(f.nodes['audit-status'].textContent,/email support@dailyworkflows\.ai/);
 f.replies.push({status:200,body:{ok:false}});await f.submit();assert.equal(f.nodes['audit-success'].hidden,true);
 f.replies.push({status:429,body:{ok:false}});await f.submit();assert.equal(f.nodes['audit-success'].hidden,true);
 f.replies.push({status:202,body:{ok:true}});await f.submit();assert.equal(new Set(f.posts.map(p=>p.payload.requestId)).size,1);
 assert.equal(f.nodes['audit-form'].hidden,true);assert.equal(f.nodes['audit-success-title'].focused,true);
 for(const p of f.posts){assert.equal(p.method,'POST');assert.equal(p.credentials,'omit');assert.equal(p.redirect,'error');assert.equal(p.headers.Authorization,'Bearer public-preview-key');assert.equal(p.headers.apikey,'public-preview-key');assert.deepEqual(Object.keys(p.payload).sort(),['dealerWebsite','dealershipLocation','email','requestId','website']);}
});
test('editing details resets request identity',async()=>{
 const f=fixture();await tick();f.replies.push(new Error('lost'));await f.submit();
 f.nodes['audit-location'].value='Columbia, SC';f.nodes['audit-fields'].listeners.input();f.replies.push({status:200,body:{ok:true}});await f.submit();
 assert.notEqual(f.posts[0].payload.requestId,f.posts[1].payload.requestId);assert.equal(f.posts[1].payload.dealershipLocation,'Columbia, SC');
 assert.equal(f.nodes['audit-success-message'].textContent,'Original confirmation');
 assert.equal(f.nodes['audit-success'].hidden,false);
});
test('audit timeout can be retried with the same ID, then saved 202 stops retries', async () => {
 const f=fixture(); await tick();
 f.replies.push(Object.assign(new Error('timeout'),{name:'AbortError'}));
 await f.submit();
 assert.match(f.nodes['audit-status'].textContent,/confirmed in time/);
 assert.equal(f.nodes['audit-form'].hidden,false);
 assert.equal(f.nodes['audit-submit'].disabled,false);
 f.replies.push({status:202,body:{ok:false}});
 await f.submit();
 assert.equal(f.nodes['audit-success'].hidden,true);
 f.replies.push({status:202,body:{ok:true}});
 await f.submit();
 assert.equal(f.nodes['audit-form'].hidden,true);
 assert.equal(f.nodes['audit-success'].hidden,false);
 assert.equal(f.nodes['audit-success-title'].focused,true);
 const message=f.nodes['audit-success-message'].textContent;
 assert.match(message,/audit request is saved.*email may be delayed.*no need to submit again.*support@dailyworkflows\.ai/i);
 assert.doesNotMatch(message,/dealer\.example|team@example|Charleston/i);
 await f.submit();
 assert.equal(f.posts.length,3);
 assert.equal(new Set(f.posts.map(p=>p.body)).size,1);
});
test('audit 202 also replaces the earlier cached confirmation paragraph', async () => {
 const f=fixture(); await tick();
 const paragraph=f.nodes['audit-success-message'];
 delete f.nodes['audit-success-message'];
 f.nodes['audit-success'].querySelector=selector=>selector==='p' ? paragraph : null;
 f.replies.push({status:202,body:{ok:true}});
 await f.submit();
 assert.match(paragraph.textContent,/email may be delayed/i);
 assert.equal(f.nodes['audit-success'].hidden,false);
});
test('failed configuration or unexpected destination disables form with email fallback',async()=>{
 for(const options of [{badConfig:true},{configEndpoint:'https://example.invalid/intake'}]){const f=fixture(options);await tick();assert.equal(f.nodes['audit-submit'].disabled,true);assert.equal(f.nodes['audit-config-retry'].hidden,false);assert.equal(f.posts.length,0);assert.match(f.nodes['audit-status'].textContent,/support@dailyworkflows\.ai/);}
});
test('dealer domains default to HTTPS and keep the same normalized request on retries', async () => {
 const f=fixture(); await tick();
 const input=f.nodes['audit-dealer-website'];
 input.value=' www.example.com/inventory ';
 f.replies.push(new Error('lost'));
 await f.submit();
 assert.equal(f.posts[0].payload.dealerWebsite,'https://www.example.com/inventory');
 assert.equal(input.value,' www.example.com/inventory ');
 f.replies.push(new Error('lost'));
 await f.submit();
 assert.equal(f.posts[1].body,f.posts[0].body);
 input.value='example.com';
 f.nodes['audit-fields'].listeners.input();
 f.replies.push({status:200,body:{ok:true}});
 await f.submit();
 assert.notEqual(f.posts[2].payload.requestId,f.posts[0].payload.requestId);
 assert.equal(f.posts[2].payload.dealerWebsite,'https://example.com/');
 assert.equal(f.nodes['audit-success'].hidden,false);
});
test('public URLs preserve HTTP or HTTPS, path and query, omitting the private fragment', async () => {
 for(const [value,expected] of [
  ['HTTP://Dealer.Example.com/Used?show=all#detail','http://dealer.example.com/Used?show=all'],
  ['https://dealer.example.com:8443/Inventory','https://dealer.example.com:8443/Inventory'],
  ['EXAMPLE.com/inventory?make=Ford','https://example.com/inventory?make=Ford'],
 ]){
  const f=fixture(); await tick();
  f.nodes['audit-dealer-website'].value=value;
  f.replies.push({status:200,body:{ok:true}});
  await f.submit();
  assert.equal(f.posts.length,1);
  assert.equal(f.posts[0].payload.dealerWebsite,expected);
 }
});
test('unsafe/missing websites and whitespace locations never reach transport',async()=>{
 for(const url of [
  '', 'javascript:alert(1)', 'ftp://dealer.example.com', 'custom.scheme://dealer.example.com',
  '//dealer.example.com', 'https:dealer.example.com', 'https://user:password@dealer.example.com',
  'user@dealer.example.com', 'user:password@dealer.example.com', 'https://@dealer.example.com',
  'http://localhost', 'http://127.0.0.1', '127.1', '192.168.1.20', '[::1]',
  'dealer.localhost.', 'dealer.local', 'dealer.internal', 'dealer..example.com', 'my dealer.com',
  'dealer.example.com\\@other.example.com', 'dealer.example.com/%0a', 'example.com/'+'x'.repeat(2030),
 ]){
  const f=fixture();await tick();f.nodes['audit-dealer-website'].value=url;await f.submit();
  assert.equal(f.posts.length,0,url);
  assert.match(f.nodes['audit-dealer-website'].validityMessage,/public dealership website/);
 }
 const f=fixture();await tick();f.nodes['audit-location'].value='  ';await f.submit();assert.equal(f.posts.length,0);
});
test('QR page collects minimal details and distinguishes private comparisons',()=>{
 const page=fs.readFileSync(new URL('../free-audit.html',import.meta.url),'utf8');
 assert.match(page,/<link rel="canonical" href="https:\/\/dailyworkflows.ai\/free-audit.html">/);
 assert.doesNotMatch(page,/type="(?:password|tel)"|checkout\.stripe|<iframe/i);
 assert.match(page,/separately arranged, authorized comparison/);assert.match(page,/does not run an automatic Facebook scan/);assert.match(page,/results are not guaranteed/);
 assert.deepEqual([...page.matchAll(/<input[^>]*name="([^"]+)"/g)].map(x=>x[1]),['dealerWebsite','dealershipLocation','email','website']);
});
