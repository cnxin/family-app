import assert from 'node:assert/strict';
import {
  assertValidDailySchedule,
  dailyCycleLabel,
  evaluateDailySchedule,
} from '../src/smart-home/smart-home-daily-schedule';

// 1. 格式与周期校验
assertValidDailySchedule('23:00', 0);
assertValidDailySchedule('07:30', 1);
assertValidDailySchedule('09:15', 2);
assert.throws(() => assertValidDailySchedule('24:00', 0));
assert.throws(() => assertValidDailySchedule('7:30', 0));
assert.throws(() => assertValidDailySchedule('23:00', 3));

assert.equal(dailyCycleLabel(0), '每天');
assert.equal(dailyCycleLabel(1), '工作日');
assert.equal(dailyCycleLabel(2), '周末');

// 2. 家庭时区与 15 分钟容差窗口（2027-01-01 周五 15:05Z = 上海周五 23:05，檀香山周五 05:05）
const fridayUtc = new Date('2027-01-01T15:05:00.000Z');
const shanghaiHit = evaluateDailySchedule('23:00', 0, 'Asia/Shanghai', fridayUtc);
assert.equal(shanghaiHit?.due, true);
assert.equal(shanghaiHit?.occurrenceKey, 'daily:2027-01-01:23:00');

const honoluluMiss = evaluateDailySchedule('23:00', 0, 'Pacific/Honolulu', fridayUtc);
assert.equal(honoluluMiss?.due, false);

const honoluluHit = evaluateDailySchedule('05:00', 1, 'Pacific/Honolulu', fridayUtc);
assert.equal(honoluluHit?.due, true);
assert.equal(honoluluHit?.occurrenceKey, 'daily:2027-01-01:05:00');

// 超过 15 分钟窗口不再补跑，避免新建过去时刻的规则当天误触发
const expiredWindow = evaluateDailySchedule('22:30', 0, 'Asia/Shanghai', fridayUtc);
assert.equal(expiredWindow?.due, false);

// 3. 工作日 vs 周末过滤（2027-01-02 周六 15:00Z = 上海周六 23:00）
const saturdayUtc = new Date('2027-01-02T15:00:00.000Z');
assert.equal(evaluateDailySchedule('23:00', 1, 'Asia/Shanghai', saturdayUtc)?.due, false);
assert.equal(evaluateDailySchedule('23:00', 2, 'Asia/Shanghai', saturdayUtc)?.due, true);
assert.equal(evaluateDailySchedule('23:00', 0, 'Asia/Shanghai', saturdayUtc)?.due, true);

console.log('✓ smart-home-daily-schedule.check 通过（跨时区、周期过滤、15 分钟容差窗口）');
