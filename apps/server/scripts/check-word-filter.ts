import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clubBubbleText } from '@cziu/shared';
import { WordFilter } from '../src/filter';
import { sanitizePlayerText } from '../src/playerText';

const filter = new WordFilter(fileURLToPath(new URL('../data/badwords.txt', import.meta.url)));
const cases: string[] = [];
const check = (name: string, run: () => void) => { run(); cases.push(name); console.log('PASS ' + name); };

check('ordinary Chinese and Latin words keep their exact text', () => {
  for (const text of [
    '今天温度很高', '妈妈给我做了面包', '妈妈的书', '他妈妈的花园', '这是妈妈的菜园',
    '装傻逼真', '他去死海旅游', '做爱心活动', '护理课讨论护士工作', '我们推选社团主席',
    '肺炎康复后回学校', '学校开展疫情防护课', '学习Java编程', 'small game',
    'class assignment shitake ascribe scunthorpe', '农田里的草、泥、马', '服务学习',
    '兼职招聘', '贷款与充值说明', '妈妈喜欢这个', '摄影学习裸体与人体比例',
  ]) { assert.equal(filter.clean(text), text, text); assert.equal(filter.has(text), false, text); }
});
check('spaces, punctuation, CRLF and Unicode line separators never join phrases', () => {
  for (const separator of [' ', '\t', '\r', '\n', '\r\n', '.', ',', '。', '，', '！', '？', '；', ':', '_', '-', '*', '~', '·', '\u2028', '\u2029']) {
    for (const [a, b] of [['傻', '逼'], ['操', '你'], ['fu', 'ck']]) {
      const text = a + separator + b;
      assert.equal(filter.clean(text), text, JSON.stringify(text));
      const final = sanitizePlayerText(text, 60);
      assert.equal(filter.has(final), false, JSON.stringify(final));
    }
  }
  for (const text of ['傻<逼', '傻>逼', '傻\u0000逼', '傻\u000b逼', '傻\u0085逼', '傻\u202e逼']) {
    assert.equal(filter.has(text), false);
    assert.equal(filter.has(sanitizePlayerText(text, 60)), false);
  }
});
check('club bubbles retain boundaries before whitespace folding and length checks', () => {
  for (const separator of ['<', '>', '\u0000', '\u000b', '\u0085', '\u200e', '\u202e', '\n', '。']) {
    const text = clubBubbleText('傻' + separator + '逼');
    assert.equal(filter.has(text), false, JSON.stringify(text));
  }
  assert.equal(clubBubbleText('  招新  \n 同学  '), '招新 同学');
  for (const hidden of ['\u00ad', '\u034f', '\u200b', '\u200c', '\u200d', '\u2060', '\ufeff']) assert(filter.has(clubBubbleText('傻' + hidden + '逼')));
  assert.equal([...clubBubbleText('新'.repeat(25))].length, 25);
});
check('clear phrases and complete English words match; safe parts remain unchanged', () => {
  for (const text of ['傻逼', '你这个傻逼', '操你妈', 'FUCK!', 'fucking', 'bitch', 'asshole', '色情网站', '出售冰毒', '出售枪支', '网络赌博']) {
    assert(filter.has(text), text); assert.notEqual(filter.clean(text), text, text);
  }
  assert.equal(filter.clean('你好，傻逼。继续聊天'), '你好，**。继续聊天');
  assert.equal(filter.clean('FUCK! class'), '****! class');
  assert.equal(filter.clean('妈妈的书，傻逼'), '妈妈的书，**');
});
check('fullwidth and hidden joiners match with original grapheme ranges masked', () => {
  assert.equal(filter.clean('ｆｕｃｋ'), '****');
  assert.equal(filter.clean('傻\u200b逼'), '***');
  assert.equal(filter.clean('Ｆ\u200dＵＣＫ'), '*****');
  for (const hidden of ['\u00ad', '\u034f', '\u200b', '\u200c', '\u200d', '\u2060', '\ufeff']) assert(filter.has('傻' + hidden + '逼'));
  assert.equal(filter.clean('👍🏽妈妈的菜园🙂'), '👍🏽妈妈的菜园🙂');
});
check('each field and request is independent and filtering is idempotent', () => {
  assert.equal(filter.has('傻'), false); assert.equal(filter.has('逼'), false);
  const masked = filter.clean('傻逼，FUCK，出售冰毒');
  assert.equal(filter.clean(masked), masked);
});
check('missing/empty word lists fail closed; custom entries stay literal and overlap', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cziu-word-filter-'));
  try {
    assert.throws(() => new WordFilter(join(dir, 'missing.txt')), /refusing to start/);
    const path = join(dir, 'words.txt'); writeFileSync(path, '# comment\n', 'utf8');
    assert.throws(() => new WordFilter(path), /empty/);
    writeFileSync(path, '# literal fixture\n操你\n操你妈\nc++\n.', 'utf8');
    const literal = new WordFilter(path);
    assert.equal(literal.clean('操你妈'), '***');
    assert.equal(literal.clean('plain abc language'), 'plain abc language');
    assert.equal(literal.clean('你好。'), '你好。');
  } finally {
    assert(resolve(dir).startsWith(resolve(tmpdir()) + sep)); rmSync(dir, { recursive: true });
  }
});
console.log(JSON.stringify({ passed: true, groups: cases.length, words: filter.size, node: process.versions.node, icu: process.versions.icu, cases }));
