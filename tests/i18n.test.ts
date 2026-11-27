import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import zh from '../src/i18n/zh.json';
import { placeholders, translate } from '../src/i18n/dict';
import { RULES } from '../src/spec/index';
import { NOSE_VARIANTS, PAPER_VARIANTS, TAIL_VARIANTS, TRAIL_STYLES, WING_VARIANTS } from '../src/spec/types';

const enDict = en as Record<string, string>;
const zhDict = zh as Record<string, string>;
const enKeys = Object.keys(enDict).sort();
const zhKeys = Object.keys(zhDict).sort();

describe('i18n parity (en.json is the source of truth)', () => {
  it('zh.json has exactly the same keys as en.json', () => {
    expect(zhKeys.filter((k) => !(k in enDict))).toEqual([]);
    expect(enKeys.filter((k) => !(k in zhDict))).toEqual([]);
    expect(zhKeys).toEqual(enKeys);
  });

  it('no empty strings in either language', () => {
    expect(enKeys.filter((k) => !enDict[k]!.trim())).toEqual([]);
    expect(zhKeys.filter((k) => !zhDict[k]!.trim())).toEqual([]);
  });

  it('placeholder sets match per key', () => {
    const bad = enKeys.filter((k) => placeholders(enDict[k]!).join() !== placeholders(zhDict[k] ?? '').join());
    expect(bad).toEqual([]);
  });

  it('Chinese red-pen phrases stay within 12 characters', () => {
    const long = zhKeys.filter((k) => k.endsWith('.redpen') && [...zhDict[k]!].length > 12);
    expect(long).toEqual([]);
  });

  it('every scoring rule has a title, red-pen phrase, and actionable fix tip', () => {
    for (const id of Object.keys(RULES)) {
      expect(enDict[`finding.${id}.title`], id).toBeTruthy();
      expect(enDict[`finding.${id}.redpen`], id).toBeTruthy();
      expect(enDict[`finding.${id}.tip`], id).toBeTruthy();
    }
  });

  it('every module, variant, dimension and hardware kind has a display name', () => {
    const variants: [string, readonly string[]][] = [
      ['nose', NOSE_VARIANTS],
      ['wings', WING_VARIANTS],
      ['tail', TAIL_VARIANTS],
      ['paper', PAPER_VARIANTS],
      ['aeroFx', TRAIL_STYLES],
    ];
    for (const [m, list] of variants) {
      expect(enDict[`module.${m}.name`]).toBeTruthy();
      expect(enDict[`module.${m}.why`]).toBeTruthy();
      for (const v of list) {
        expect(enDict[`module.${m}.${v}.name`], `${m}.${v}`).toBeTruthy();
        expect(enDict[`module.${m}.${v}.desc`], `${m}.${v}`).toBeTruthy();
        expect(enDict[`unlock.${m}.${v}`], `unlock.${m}.${v}`).toBeTruthy();
      }
    }
    for (const d of ['structure', 'modularity', 'naming', 'readability', 'hygiene', 'guard']) expect(enDict[`dim.${d}.name`]).toBeTruthy();
    for (const h of ['paperclip', 'sticky_note', 'lead_weight', 'patch_tape', 'hex_shield', 'gold_crest', 'fuel_pod']) expect(enDict[`hardware.${h}.label`]).toBeTruthy();
    for (const h of ['hex_shield', 'gold_crest', 'fuel_pod']) expect(enDict[`unlock.hardware.${h}`]).toBeTruthy();
  });

  it('covers every import error kind and 4 SVG folding steps', () => {
    for (const k of ['badUrl', 'notFound', 'forbidden', 'rateLimit', 'tooLarge', 'extension', 'offline', 'timeout', 'network', 'noFiles', 'binary']) expect(enDict[`import.err.${k}`], k).toBeTruthy();
    for (const n of [1, 2, 3, 4]) expect(enDict[`svg.step.${n}`]).toBeTruthy();
  });

  it('uses the glossary for module and variant names', () => {
    expect(zhDict['module.wings.royal_glider.name']).toBe('皇家宽翼');
    expect(zhDict['module.paper.graph_scrap.name']).toBe('方格作业纸');
    expect(zhDict['dim.readability.name']).toBe('可读性');
    expect(zhDict['finding.G-1.redpen']).toBe('吞掉错误了！');
  });

  it('translate() fills placeholders and falls back to English, then the key', () => {
    expect(translate('en', 'ui.tip.items', { count: 3 })).toBe('3 items');
    expect(translate('zh', 'ui.tip.items', { count: 3 })).toBe('3 个挂件');
    expect(translate('zh', 'no.such.key')).toBe('no.such.key');
  });
});
