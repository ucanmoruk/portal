require('./register-local-ts.cjs');
const assert = require('node:assert/strict');
const { findCompany, companyKey } = require('../lib/spektrotek/customerIdentity.ts');
const rows = [{id:'1',name:'İstanbul Laboratuvar A.Ş.',taxNumber:'1234567890'},{id:'2',name:'Ankara Analiz',taxNumber:'0987654321'}];
assert.equal(companyKey(' İSTANBUL Laboratuvar A.Ş. '),companyKey(rows[0].name));
assert.equal(findCompany(rows,'  istanbul laboratuvar a.ş. ').id,'1');
assert.equal(findCompany(rows,'Farklı unvan','123 456 7890').id,'1');
assert.equal(findCompany(rows,'İstanbul Laboratuvar A.Ş.','1111111111'),undefined);
assert.equal(findCompany(rows,'Farklı firma'),undefined);
assert.throws(()=>findCompany([...rows,{...rows[0],id:'3'}],rows[0].name),/Birden fazla/);
// No match by e-mail and no tenant-global lookups: the caller supplies only Spektrotek firms.
assert.equal(findCompany([{id:'4',name:'Diğer Şirket',email:'shared@example.com'}],'Yeni Şirket'),undefined);
console.log('PASS: Turkish name normalization, tax identity, conflicting tax IDs, ambiguous identities, shared mailbox isolation.');
