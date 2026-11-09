import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Store } from '../src/store';
import { Game } from '../src/game';
import { StudentRoster, loadStudentRoster } from '../src/studentRoster';

const dir = mkdtempSync(join(tmpdir(), 'cziu-student-check-'));
const store = new Store(':memory:');
const meta = JSON.parse(readFileSync(new URL('../../client/public/campus/campus.json', import.meta.url), 'utf8'));
const roster = new StudentRoster([{ name: '测试同学', sid: '20260000001' }, { name: '另一同学', sid: '20260000002' },
  { name: '同名甲', sid: '20260000003' }, { name: '同名乙', sid: '20260000003' }]);
const game = new Game(store.db, meta, dir, false, roster);
let serial = 0, passed = 0;
const account = () => {
  const n = ++serial, result = store.register(`test_${n}`, randomBytes(16).toString('hex'), `核验${n}`, '');
  assert(typeof result !== 'string'); return result.account.id;
};
const count = () => (store.db.prepare('select count(*) n from students').get() as {n:number}).n;
const test = (name: string, run: () => void) => { run(); passed++; console.log('PASS ' + name); };
try {
  test('mismatches do not create applications or grant roles', () => {
    const a=account();
    for (const [name,sid,reason] of [['错误姓名','20260000001','name_mismatch'],['测试同学','99999999999','not_found'],['同名甲','20260000003','ambiguous']]) {
      const r=game.verifyStudent(a,name,sid,''); assert('reason' in r && r.reason===reason); assert.equal(count(),0);assert.equal(game.role(a),'player');
    }
  });
  test('exact pair immediately grants identity and persists an approved record', () => {
    const a=account(),r=game.verifyStudent(a,' 测试 同学 ','２０２６００００００１','');
    assert('status' in r && r.status==='verified');assert.equal(game.role(a),'student');assert.equal(game.state(a)?.pending,false);
    assert.equal(game.students('ok').length,1);assert.equal(count(),1);
    game.verifyStudent(a,'测试同学','20260000001','');assert.equal(count(),1);
  });
  test('manual review requires explicit choice and remains reviewable', () => {
    const a=account(),before=count();game.verifyStudent(a,'名单外同学','99999999999','');assert.equal(count(),before);
    const r=game.verifyStudent(a,'名单外同学','99999999999','测试学院',true);assert('status'in r&&r.status==='pending');
    assert.equal(game.role(a),'player');assert.equal(game.state(a)?.pending,true);
    game.verifyStudent(a,'名单外同学','99999999999','',true);assert.equal(count(),before+1);
    const pending=game.students('pending') as {id:number;acct:number}[];const row=pending.find(x=>x.acct===a)!;
    assert.equal(game.reviewStudent(row.id,true,'核对通过'),a);assert.equal(game.role(a),'student');
  });
  test('rejected player can correct information and automatically pass', () => {
    const a=account();game.verifyStudent(a,'错误姓名','20260000002','',true);
    const row=(game.students('pending') as {id:number;acct:number}[]).find(x=>x.acct===a)!;
    game.reviewStudent(row.id,false,'资料有误');assert.equal(game.state(a)?.pending,false);
    const r=game.verifyStudent(a,'另一同学','20260000002','');assert('status'in r&&r.status==='verified');assert.equal(game.role(a),'student');
  });
  test('invalid input never changes identity', () => {
    const a=account(),before=count();
    for (const [name,sid] of [['','20260000001'],['测试同学','123'],['<script>','20260000001'],['测试同学',"20260000001' OR 1=1"]]) assert('error'in game.verifyStudent(a,name,sid,'',true));
    assert.equal(count(),before);assert.equal(game.role(a),'player');
  });
  test('approval transaction rolls back its application if role update fails', () => {
    const a=account(),before=count();store.db.exec(`create trigger student_check_fail before update of role on accounts when new.id=${a} begin select raise(abort,'test rollback'); end`);
    assert.throws(()=>game.verifyStudent(a,'测试同学','20260000001',''));assert.equal(count(),before);assert.equal(game.role(a),'player');
    store.db.exec('drop trigger student_check_fail');
  });
  test('missing and corrupt private roster fail closed and offer manual review', () => {
    writeFileSync(join(dir,'broken.json'),'{broken');
    for(const p of ['missing.json','broken.json'])assert.equal(loadStudentRoster(join(dir,p)).match('测试同学','20260000001'),'unavailable');
    const offline=new Game(store.db,meta,dir),a=account();
    const r=offline.verifyStudent(a,'测试同学','20260000001','');assert('reason'in r&&r.reason==='unavailable');assert.equal(offline.role(a),'player');
    const manual=offline.verifyStudent(a,'测试同学','20260000001','',true);assert('status'in manual&&manual.status==='pending');
  });
  if(process.env.STUDENT_ROSTER_FILE) test('all extracted real student pairs validate without logging identity data',()=>{
    const data=JSON.parse(readFileSync(process.env.STUDENT_ROSTER_FILE!,'utf8'));
    const real=loadStudentRoster(process.env.STUDENT_ROSTER_FILE!);
    assert.equal(real.size,7473);assert.equal(data.students.length,7473);
    for(const row of data.students)assert.equal(real.match(row.name,row.sid),'matched');
  });
  console.log(`${passed} student verification groups passed`);
} finally {store.db.close();}
