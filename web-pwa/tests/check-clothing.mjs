import test from 'node:test';
import assert from 'node:assert/strict';
import {isApparel,parseClass,readCareMaterials,makeDraft} from '../dist/draft.mjs';
test('concrete clothing category wins, including typical resale clothes',()=>{
 for(const [caption,expected] of [
 ['a black hoodie','Hættetrøje'],['a zip-up hooded sweatshirt','Hættetrøje'],
 ['a pair of blue jeans','Jeans'],['a black denim skirt','Nederdel'],
 ['an oversized white blouse','Bluse'],['a green polo shirt','Poloshirt'],
 ['a beige trench coat','Frakke'],['a knitted cardigan','Cardigan'],
 ['a sleeveless vest','Vest'],['a light blue shirt','Skjorte'],
 ['a pair of shorts','Shorts']
 ]) {assert.equal(parseClass(caption),expected,caption);assert.equal(isApparel(expected),true);}
 assert.equal(parseClass('a couch behind a jacket'),'');
 assert.equal(isApparel('Gamerstol'),false);
});
test('read only a complete unambiguous dry label composition',()=>{
 assert.equal(readCareMaterials('75% COTTON\n25% POLYESTER'),'75 % bomuld, 25 % polyester');
 assert.equal(readCareMaterials('100 % Baumwolle'), '100 % bomuld');
 assert.equal(readCareMaterials('100% COTTON / 100% BAUMWOLLE'), '100 % bomuld');
 assert.equal(readCareMaterials('70% COTTON'), '');
 assert.equal(readCareMaterials('100% COTTON\n100% POLYESTER'), '');
 assert.equal(readCareMaterials('100% satisfaction'), '');
});
test('material goes into the editable description, never the marketplace query',()=>{
 const draft=makeDraft({brand:'Adidas',item:'Hættetrøje',size:'XL',material:'100 % bomuld'});
 assert.match(draft.body,/Materiale: 100 % bomuld/);
 assert.equal(draft.query,'Adidas Hættetrøje XL');
});
