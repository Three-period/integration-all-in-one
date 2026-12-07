/** Permissions shared by testing reports, defects and the two approval gates. */
import { can } from '../domain/permissions.js';
import { isTestKindEnabled } from '../domain/testing.js';
import { project, state } from '../store/state.js';
import { getReleaseGate } from './version-anchor.js';

export const TEST_APPROVAL_STAGES = ['testing', 'systemTesting'];

export function testKindInScope(kind, stage) {
  return (kind === 'system') === (stage === 'systemTesting');
}

export function testKindAvailable(kind, gate = getReleaseGate()) {
  return Boolean(
    gate.commit &&
    !gate.testPass &&
    isTestKindEnabled(project(), kind) &&
    (kind === 'system' ? gate.preTestPass : !gate.preTestPass),
  );
}

export function canExecuteTest(kind) {
  return (
    can(state.role, kind === 'system' ? 'testing.executeSystem' : 'testing.execute') &&
    testKindAvailable(kind)
  );
}

export function canReturnTest(kind) {
  return (
    can(state.role, 'testing.returnToDevelopment') &&
    (kind === 'system' ? state.role === 'systemTester' : state.role !== 'systemTester') &&
    testKindAvailable(kind)
  );
}
