import { beforeEach, describe, expect, it } from 'vitest';
import { basicsMissing, screenValue, useStore } from './store';

const s = () => useStore.getState();

describe('RSV risk group', () => {
  beforeEach(() => s().reset());

  it('asks for the level only when RSV is ticked', () => {
    s().commit('risk_groups', ['influenza_risk']);
    expect(basicsMissing(s().answered)).not.toContain('rsv_risk_level');
    expect(s().values['conditions.indications.rsv_high_risk']).toBe(false);
    expect(s().values['conditions.indications.rsv_very_high_risk']).toBe(false);

    s().commit('risk_groups', ['influenza_risk', 'rsv_risk']);
    expect(basicsMissing(s().answered)).toContain('rsv_risk_level');
    expect(screenValue('risk_groups', s().values)).toEqual(['influenza_risk', 'rsv_risk']);
  });

  it('fills the backend flag that matches the level', () => {
    s().commit('risk_groups', ['rsv_risk']);
    s().commit('rsv_risk_level', 'very_high');
    expect(s().values['conditions.indications.rsv_high_risk']).toBe(false);
    expect(s().values['conditions.indications.rsv_very_high_risk']).toBe(true);
    expect(basicsMissing(s().answered)).not.toContain('rsv_risk_level');

    // Unticking RSV later clears both levels and drops the follow-up.
    s().commit('risk_groups', []);
    expect(s().values['conditions.indications.rsv_very_high_risk']).toBe(false);
    expect(s().stream.some((i) => i.type === 'entry' && i.param === 'rsv_risk_level')).toBe(false);
  });
});

describe('accepting a booklet cover page', () => {
  it('saves the confirmed birth date and leaves vaccination history awaiting entry', () => {
    useStore.getState().reset();
    useStore.getState().commit('history_known', true);
    useStore.getState().setScanDialog({ kind: 'new' });
    useStore.getState().addScanned([], '1992-03-14');

    const state = useStore.getState();
    expect(state.values.birth_date).toBe('1992-03-14');
    expect(state.doses).toEqual([]);
    expect(state.stream.some((item) => item.type === 'scan')).toBe(false);
    expect(state.recordStage).toBe('ask');
    expect(state.scanDialog).toBeNull();
  });
});
