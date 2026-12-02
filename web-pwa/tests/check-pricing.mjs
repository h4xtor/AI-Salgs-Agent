import test from 'node:test';
import assert from 'node:assert/strict';
import {soldPriceTiers, traderaPriceTiers, makeQuoteRequest} from '../dist/pricing.mjs';

test('requires five independent verified sold comparables, never mixes asking prices or currencies',()=>{
  const base=[50,80,100,150,200].map((amount,i)=>({id:'s'+i,amount,currency:'DKK',kind:'sold'}));
  assert.equal(soldPriceTiers(base.slice(0,4)),null);
  assert.equal(soldPriceTiers([...base.slice(0,4),{...base[0],amount:999}]),null);
  assert.deepEqual(soldPriceTiers([...base,{id:'x',amount:5000,currency:'DKK',kind:'asking'},{id:'y',amount:999,currency:'SEK',kind:'sold'}]),
    {quick:80,normal:100,patient:150,currency:'DKK',sample:5,source:'Egne bekræftede salg'});
});
test('Tradera suggestions are attributed and in SEK; malformed/partial data stays empty',()=>{
  assert.deepEqual(traderaPriceTiers({low:90,suggested:120,high:170,currency:'SEK'}),
    {quick:90,normal:120,patient:170,currency:'SEK',source:'Tradera · sammenlignelige salg'});
  for(const payload of [{currency:'SEK'},{low:120,suggested:100,high:150,currency:'SEK'},
    {low:80,suggested:100,high:150,currency:'DKK'},{low:'80',suggested:100,high:150,currency:'SEK'}])
    assert.equal(traderaPriceTiers(payload),null);
});
test('only allowlisted reviewed product fields and a valid category can leave the browser',()=>{
  assert.deepEqual(makeQuoteRequest({item:' Sweatshirt ',brand:'Adidas',size:'XL',notes:'private',image:'blob:x',model:'',price:99},123),{query:'Adidas Sweatshirt XL',categoryId:123});
  assert.equal(makeQuoteRequest({item:'x'},1),null);
  assert.equal(makeQuoteRequest({item:'Sweatshirt'},'2x'),null);
  assert.equal(makeQuoteRequest({item:'Sweatshirt',brand:'x'.repeat(101)},3),null);
});
