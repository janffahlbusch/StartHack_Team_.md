import { describe, expect, it } from 'vitest';
import { useStore } from './store';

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
