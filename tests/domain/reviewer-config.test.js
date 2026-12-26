import { describe, expect, it } from 'vitest';
import { PROJECT_REVIEWER_KEYS, requiredReviewerKeys } from '../../src/domain/stages.js';
describe('生命周期审核人配置',()=>{
  it('完整八个审核节点，不包含版本提测、ECN或发布',()=>{
    expect(PROJECT_REVIEWER_KEYS).toEqual(['planning','requirements','软件规格书','软件架构设计','概要设计','详细设计','testing','systemTesting']);
    expect(requiredReviewerKeys('I')).toEqual(PROJECT_REVIEWER_KEYS);
  });
  it('分类与裁剪只影响适用性，不增加审核节点',()=>{
    expect(requiredReviewerKeys('II')).not.toContain('软件架构设计');
    expect(requiredReviewerKeys('II')).toContain('概要设计');
    expect(requiredReviewerKeys('III')).not.toContain('概要设计');
    expect(requiredReviewerKeys('IV')).toEqual(['planning','requirements','软件规格书','testing','systemTesting']);
    expect(requiredReviewerKeys('I',{'design:概要设计':true,'design-delivery:详细设计':true,'test:system':true})).toEqual(['planning','requirements','软件规格书','软件架构设计','testing']);
  });
});
