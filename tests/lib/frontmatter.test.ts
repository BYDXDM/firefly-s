import { describe, it, expect } from 'vitest';
import { yamlScalar } from '@/lib/frontmatter';
import { pickSeasonVoice } from '@/data/alice-voice-lines';

/** lib/frontmatter yamlScalar — frontmatter 拼接的唯一转义出口 */
describe('yamlScalar', () => {
  it('普通字符串原样输出（合法 YAML 双引号标量）', () => {
    expect(yamlScalar('hello')).toBe('"hello"');
  });

  it('双引号/反斜杠被正确转义，不再打挂 frontmatter', () => {
    expect(yamlScalar('说"引号"')).toBe('"说\\"引号\\""');
    expect(yamlScalar('反\\斜')).toBe('"反\\\\斜"');
  });

  it('换行被转义为 \\n（坏标题曾让全站构建失败）', () => {
    expect(yamlScalar('第一行\n第二行')).toBe('"第一行\\n第二行"');
    expect(JSON.parse(yamlScalar('第一行\n第二行'))).toBe('第一行\n第二行');
  });

  it('冒号 + 空格不会制造多余的 YAML 键', () => {
    const v = yamlScalar('key: value');
    expect(v).toBe('"key: value"');
    expect(JSON.parse(v)).toBe('key: value');
  });

  it('非字符串输入输出空字符串', () => {
    expect(yamlScalar(undefined)).toBe('""');
    expect(yamlScalar(null)).toBe('""');
    expect(yamlScalar(42)).toBe('""');
  });
});

/** data/alice-voice-lines pickSeasonVoice — 节日语音日期彩蛋映射 */
describe('pickSeasonVoice', () => {
  it('生日（03-25）/ 万圣节 / 圣诞 / 元旦命中专属语音', () => {
    expect(pickSeasonVoice(new Date(2026, 2, 25))).toBe('/voice/alice/season-birthday.mp3');
    expect(pickSeasonVoice(new Date(2026, 9, 31))).toBe('/voice/alice/season-halloween.mp3');
    expect(pickSeasonVoice(new Date(2026, 11, 24))).toBe('/voice/alice/season-xmas.mp3');
    expect(pickSeasonVoice(new Date(2026, 11, 25))).toBe('/voice/alice/season-xmas.mp3');
    expect(pickSeasonVoice(new Date(2027, 0, 1))).toBe('/voice/alice/season-newyear.mp3');
  });

  it('教师节（09-10）借用致谢线 memorial-3', () => {
    expect(pickSeasonVoice(new Date(2026, 8, 10))).toBe('/voice/alice/memorial-3.mp3');
  });

  it('普通日期返回 null，由调用方走普通轮换池', () => {
    expect(pickSeasonVoice(new Date(2026, 4, 1))).toBeNull();
    expect(pickSeasonVoice(new Date(2026, 8, 9))).toBeNull(); // 教师节前一天
  });
});
