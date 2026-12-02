import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../dist/draft.mjs';
test('conservative types cover photographed garments and gaming chairs', () => {
 assert.equal(p.parseClass('A black crew-neck sweatshirt.'),'Sweatshirt');
 assert.equal(p.parseClass('Adidas sweater.','Adidas'),'Trøje');
 assert.equal(p.parseClass('A zip-up track jacket'),'Træningsjakke');
 assert.equal(p.parseClass('A gaming chair'),'Gamerstol');
 assert.equal(p.parseClass('A living room with a chair'),'');
 assert.equal(p.parseClass('Bedsteam Gamer Stool.'),'');
 assert.equal(p.parseClass('Clothes.'),'');
});
test('clothing size comes from a clear label and multiple regional columns never invent a value', () => {
 assert.equal(p.readApparelSize('LACOSTE\nXXL','Lacoste'),'XXL');
 assert.equal(p.readApparelSize('adidas\nUK US\nXL XL\nJ CDN\n4XO XL/TG','Adidas'),'XL');
 assert.equal(p.readApparelSize('adidas\nUK US\nXL XXL','Adidas'),'');
 assert.equal(p.readApparelSize('adidas\nUK US\nX L XL','Adidas'),'');
 assert.equal(p.readApparelSize('adidas\n4XL','Lacoste'),'');
 assert.equal(p.readApparelSize('Størrelse: XL\nSize: XXL',''),'');
 assert.equal(p.readApparelSize('Str. XXL',''),'XXL');
});
test('search and draft carry a seller-confirmed size and not an invented model',()=>{
 const d=p.makeDraft({item:'Træningsjakke',brand:'Lacoste',size:'XXL'});
 assert.equal(d.query,'Lacoste Træningsjakke XXL');
 assert.match(d.body,/Størrelse: XXL/);
});
test('a descriptive caption keeps only the lead object and needs independent brand evidence',()=>{
 assert.equal(p.parseClass('The single item being photographed for sale is a black Adidas sweatshirt. The type of the','Adidas'),'Sweatshirt');
 assert.equal(p.parseClass('The single item being photographed for sale is a black Adidas sweatshirt.',''),'');
 assert.equal(p.readBrand('adidas el Ål cx uy','a black Adidas sweatshirt',true),'Adidas');
 assert.equal(p.readBrand('SECRET LAB','unrelated brand on another product',false),'');
 assert.equal(p.readBrand('LACOSTE\nNIKE','a jacket',true),'');
});
import {useVisualEvidence} from '../dist/vision-evidence.mjs';
test('constrained views refine a jacket and protect the chair from the caption model',()=>{
 const pairs=(...args)=>args.map(([label,score])=>({label,score}));
 const jacket=[pairs(['a zip-up track jacket',.92]),pairs(['a zip-up track jacket',.95])];
 const chair=[pairs(['a gaming chair',.45],['an office chair',.44],['a dining chair',.08]),pairs(['a gaming chair',.65],['an office chair',.09],['a dining chair',.24])];
 assert.equal(useVisualEvidence(jacket,'Jakke',false),'Træningsjakke');
 assert.equal(useVisualEvidence(chair,'T-shirt',true),'Gamerstol');
 assert.equal(useVisualEvidence(chair,'T-shirt',false),'');
 assert.equal(useVisualEvidence([pairs(['a toilet seat',.65]),pairs(['a toilet seat',.65])],'Toilet',false),'Toilet');
});

test('accented brand OCR keeps a readable XXL label',()=>{assert.equal(p.readBrand('LACOSTÉ\nXXL','a jacket',true),'Lacoste');assert.equal(p.readApparelSize('LACOSTÉ\nXXL','Lacoste'),'XXL');});

test('sparse OCR may split sizes onto separate lines without losing columns',()=>assert.equal(p.readApparelSize('Uk Us\n{\nXL\nXL\nJ CON\n4X0',''),'XL'));
