import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeHandoff} from '../dist/marketplace-handoff.mjs';

test('five fixed HTTPS destinations get only reviewed product terms',()=>{
  const plan=makeHandoff({item:'  Træningsjakke ',brand:' H&M ',model:'A+1',size:'XXL',notes:'private address',ocr:'PASSWORD',photo:'data:SECRET'});
  assert.equal(plan.query,'H&M A+1 Træningsjakke XXL');
  assert.deepEqual(Object.keys(plan.urls),['dba','vinted','tradera','guloggratis','ebay']);
  const specs={dba:['www.dba.dk','q'], vinted:['www.vinted.dk','search_text'],
    tradera:['www.tradera.com','q'],guloggratis:['www.guloggratis.dk',null],ebay:['www.ebay.com','_nkw']};
  for(const [id,value] of Object.entries(plan.urls)){
    const u=new URL(value), [host,param]=specs[id];
    assert.equal(u.protocol,'https:'); assert.equal(u.host,host);
    assert.equal(param?u.searchParams.get(param):decodeURIComponent(u.pathname.split('/q-')[1]),plan.query);
    assert.ok(!/private|PASSWORD|SECRET/.test(value));
  }
});
test('blank item never creates links; special characters cannot alter query structure',()=>{
  assert.equal(makeHandoff({item:' \n ',brand:'Test'}),null);
  const plan=makeHandoff({item:'Tøj &token=x/#ø',brand:'',size:''});
  for(const [id,url] of Object.entries(plan.urls)){
    const u=new URL(url);
    assert.equal(u.hash,'');
    assert.equal(u.searchParams.has('token'),false);
    assert.equal(u.pathname.includes('/#'),false);
  }
});
test('bounded input including broken Unicode cannot break the search buttons',()=>{
  const broken='x'.repeat(99)+'😀';
  const plan=makeHandoff({item:broken,size:'\uD800'});
  assert.equal(new URL(plan.urls.dba).searchParams.get('q'),'x'.repeat(99)+'� �');
});
