/**
 * 加算単価の「単位」（年額・月額・日額、１事業当たり・１人当たり）が要綱の原文どおりかを確かめる。
 *
 * 入力は実施要綱（令和7年4月23日版）PDF から抜き出した別紙１ ④〜⑳・別紙10 の本文
 * （tests/fixtures/youkou-r7-*.txt）。要綱の見出しは次のとおり:
 *   ④延長保育加算（１事業当たり年額）
 *   ⑤夜間保育加算（１人当たり月額）
 *   ⑥非正規労働者受入推進加算（１事業当たり月額）
 *   ⑦ア〜ウ 病児保育加算（１事業当たり年額）
 *   ⑧ア 一般型（１事業当たり年額） / 特別支援児童加算・イ 余裕活用型（児童１人当たり日額）
 *   ⑨賃借料加算 ⑩〜⑬（１事業当たり年額）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBesshi1Sections, readTani } from '../../src/lib/parsers/besshi1-parser.js';
import { parseBesshi10 } from '../../src/lib/parsers/besshi-simple-parser.js';
import type { KasanTankaEntry } from '../../src/lib/types.js';

const FIXTURES = join(__dirname, '..', 'fixtures');

function loadSections(file: string): { title: string; text: string }[] {
  const raw = readFileSync(join(FIXTURES, file), 'utf8');
  return raw
    .split(/^=====/m)
    .filter(Boolean)
    .map(chunk => {
      const nl = chunk.indexOf('\n');
      return { title: chunk.slice(0, nl).trim(), text: chunk.slice(nl + 1) };
    });
}

const { kasan, warnings } = parseBesshi1Sections(loadSections('youkou-r7-besshi1-kasan.txt'));

function of(name: string): KasanTankaEntry[] {
  return kasan.filter(e => e.kasanName === name);
}

describe('readTani', () => {
  it('見出しの括弧書きから単位を読む', () => {
    expect(readTani('④延長保育加算（１事業当たり年額）')).toBe('１事業当たり年額');
    expect(readTani('⑤夜間保育加算（１人当たり月額）')).toBe('１人当たり月額');
    expect(readTani('(ｲ) 特別支援児童（障害児・多胎児）加算（児童１人当たり日額） 3,600 円')).toBe('児童１人当たり日額');
    expect(readTani('⑫運営支援システム導入加算（中小企業事業主に限る。１事業当たり年額） 1,000,000 円')).toBe('１事業当たり年額');
  });
});

describe('④延長保育加算', () => {
  const e = of('延長保育加算');

  it('１事業当たり年額で返す（月額ではない）', () => {
    expect(e.length).toBeGreaterThan(0);
    for (const x of e) expect(x.tani).toBe('１事業当たり年額');
  });

  it('2〜3時間・定員20人以上は 2,540,000 円（１事業当たり年額）', () => {
    const row = e.find(x => x.kubun === '2～3時間' && x.biko === '定員20人以上');
    expect(row).toMatchObject({ kingaku: 2_540_000, tani: '１事業当たり年額' });
  });

  it('列は事業主区分ではなく定員・保育士比率で分かれる（3列）', () => {
    const rows = e.filter(x => x.kubun === '2～3時間');
    expect(rows.map(x => [x.biko, x.kingaku])).toEqual([
      ['定員20人以上', 2_540_000],
      ['定員19人以下・保育士比率100％', 1_619_000],
      ['定員19人以下・保育士比率100％未満', 1_619_000],
    ]);
    expect(e.some(x => /中小企業/.test(x.biko ?? ''))).toBe(false);
  });

  it('30分・1時間・6時間以上の行も落とさない', () => {
    expect(new Set(e.map(x => x.kubun))).toEqual(new Set(['30分', '1時間', '2～3時間', '4～5時間', '6時間以上']));
    expect(e).toHaveLength(15);
    expect(e.find(x => x.kubun === '6時間以上' && x.biko === '定員20人以上')?.kingaku).toBe(6_168_000);
  });
});

describe('⑤夜間保育加算', () => {
  const e = of('夜間保育加算');
  it('１人当たり月額', () => {
    expect(e).toHaveLength(14);
    for (const x of e) expect(x.tani).toBe('１人当たり月額');
  });
  it('61人以上の区分は「61人～」', () => {
    expect(e.find(x => x.kubun === '61人～・3歳以上児')?.kingaku).toBe(16_000);
  });
});

describe('⑥非正規労働者受入推進加算', () => {
  const e = of('非正規労働者受入推進加算');
  it('１事業当たり月額で、全角数字の１人〜９人も読む', () => {
    expect(e).toHaveLength(10);
    for (const x of e) expect(x.tani).toBe('１事業当たり月額');
    expect(e[0]).toMatchObject({ kubun: '1人', kingaku: 8_000 });
    expect(e[9]).toMatchObject({ kubun: '10人以上', kingaku: 80_000 });
  });
});

describe('⑦病児保育加算', () => {
  it('3類型とも１事業当たり年額', () => {
    for (const name of ['病児保育加算（病児対応型）', '病児保育加算（病後児対応型）', '病児保育加算（体調不良児対応型）']) {
      const e = of(name);
      expect(e.length).toBeGreaterThan(0);
      for (const x of e) expect(x.tani).toBe('１事業当たり年額');
    }
    expect(of('病児保育加算（病児対応型）').find(x => x.kubun === '基本分')?.kingaku).toBe(8_443_000);
    expect(of('病児保育加算（体調不良児対応型）')[0].kingaku).toBe(4_500_000);
  });
});

describe('⑧預かりサービス加算', () => {
  it('一般型は１事業当たり年額、300人未満の行も読む', () => {
    const e = of('預かりサービス加算（一般型）').filter(x => !x.kubun.startsWith('特別支援'));
    for (const x of e) expect(x.tani).toBe('１事業当たり年額');
    expect(e[0]).toMatchObject({ kubun: '300人未満', kingaku: 2_833_000 });
    expect(e).toHaveLength(34);
  });
  it('特別支援児童加算・余裕活用型は児童１人当たり日額', () => {
    const tokubetsu = kasan.filter(x => x.kubun.startsWith('特別支援児童'));
    expect(tokubetsu).toHaveLength(2);
    for (const x of tokubetsu) expect(x).toMatchObject({ kingaku: 3_600, tani: '児童１人当たり日額' });
    expect(of('預かりサービス加算（余裕活用型）').find(x => x.kubun === '基本分'))
      .toMatchObject({ kingaku: 2_400, tani: '児童１人当たり日額' });
  });
});

describe('⑨〜⑬', () => {
  it('１事業当たり年額', () => {
    for (const name of ['賃借料加算', '保育補助者雇上強化加算', '防犯・安全対策強化加算', '運営支援システム導入加算', '連携推進加算']) {
      const e = of(name);
      expect(e.length, name).toBeGreaterThan(0);
      for (const x of e) expect(x.tani, name).toBe('１事業当たり年額');
    }
  });
  it('⑨賃借料加算の定員区分と金額', () => {
    expect(of('賃借料加算').map(x => [x.kubun, x.kingaku])).toEqual([
      ['6～12人', 2_390_000], ['13～19人', 4_021_000], ['20～30人', 4_168_000], ['31～40人', 4_967_000],
      ['41～50人', 5_617_000], ['51～60人', 5_617_000], ['61人～', 5_794_000],
    ]);
  });
  it('⑪は中小企業事業主とそれ以外で分ける', () => {
    expect(of('防犯・安全対策強化加算').map(x => [x.kubun, x.kingaku])).toEqual([
      ['中小企業事業主', 200_000],
      ['中小企業事業主以外', 100_000],
    ]);
  });
  it('⑫は中小企業事業主に限る', () => {
    expect(of('運営支援システム導入加算')[0]).toMatchObject({ kingaku: 1_000_000, biko: '中小企業事業主に限る' });
  });
});

describe('⑭改修支援加算・⑮改修実施加算', () => {
  it('⑭は千円表示の算定基礎額を円に直して返す（年額として扱わない）', () => {
    const e = of('改修支援加算');
    expect(e.map(x => x.kingaku)).toEqual([15_000_000, 24_000_000, 45_000_000, 11_380_000]);
    for (const x of e) expect(x.tani).toBe('算定基礎額');
  });
  it('⑮共同設置・共同利用連携加算は 1,000 千円', () => {
    expect(of('改修実施加算').find(x => x.kubun === '共同設置・共同利用連携加算'))
      .toMatchObject({ kingaku: 1_000_000, tani: '定額' });
  });
});

it('④〜⑳で警告が出ない（①は入力に含めないので、その0件警告だけは出る）', () => {
  expect(warnings.filter(w => !w.startsWith('基本分単価'))).toEqual([]);
});

describe('別紙10 医療的ケア児保育支援加算', () => {
  const text = readFileSync(join(FIXTURES, 'youkou-r7-besshi10.txt'), 'utf8');
  const { entries } = parseBesshi10(text);
  it('すべて年額', () => {
    expect(entries).toHaveLength(8);
    for (const x of entries) expect(x.tani).toBe('年額');
  });
  it('1名受入の2区分と②〜⑤の項目名・金額', () => {
    expect(entries.map(x => [x.komoku, x.kingaku])).toEqual([
      ['①看護師等配置（1名受入）', 5_290_000],
      ['①認定特定行為業務従事者配置（1名受入）', 4_950_000],
      ['①看護師等追加配置（2名以上受入）', 5_290_000],
      ['①認定特定行為業務従事者追加配置（2名以上受入）', 4_950_000],
      ['②研修受講支援', 300_000],
      ['③保育士等加配', 2_232_000],
      ['④個別備品整備', 100_000],
      ['⑤災害時備品整備', 100_000],
    ]);
  });
  it('2名以上受入の 4,950,000 円は認定特定行為業務従事者（看護師等ではない）', () => {
    expect(entries.filter(x => x.komoku.includes('追加配置')).map(x => [x.komoku, x.kingaku])).toEqual([
      ['①看護師等追加配置（2名以上受入）', 5_290_000],
      ['①認定特定行為業務従事者追加配置（2名以上受入）', 4_950_000],
    ]);
  });
});
