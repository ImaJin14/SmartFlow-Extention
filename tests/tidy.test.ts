import { describe, expect, it } from 'vitest';
import { clampMinutes, normalizeSettings, storeFromRaw } from '../src/shared/storage';
import { domainSuggestions, duplicateTabIds, siteName } from '../src/shared/tidy';
import type { LiveTab } from '../src/shared/workspace';

let next = 1;
const tab = (url: string, over: Partial<LiveTab> = {}): LiveTab => ({ id: next++, windowId: 1, index: next, pinned: false, groupId: -1, url, ...over });

describe('grouping suggestions', () => {
  it('suggests sites with three or more loose tabs, biggest first', () => {
    const tabs = [
      tab('https://github.com/a'), tab('https://github.com/b'), tab('https://www.github.com/c'),
      tab('https://docs.acme.io/1'), tab('https://docs.acme.io/2'), tab('https://docs.acme.io/3'), tab('https://docs.acme.io/4'),
      tab('https://news.com/1'), tab('https://news.com/2'),
    ];
    const suggestions = domainSuggestions(tabs);
    expect(suggestions.map((s) => [s.host, s.title, s.tabIds.length])).toEqual([
      ['docs.acme.io', 'acme', 4],
      ['github.com', 'github', 3],
    ]);
  });

  it('leaves pinned, grouped and non-web tabs alone and never mixes windows', () => {
    const tabs = [
      tab('https://a.com/1', { pinned: true }), tab('https://a.com/2', { groupId: 4 }), tab('https://a.com/3'), tab('https://a.com/4'),
      tab('https://a.com/5', { windowId: 2 }), tab('chrome://settings'), tab('chrome://history'), tab('chrome://flags'),
    ];
    expect(domainSuggestions(tabs)).toEqual([]);
  });
});

describe('site names', () => {
  it('picks the recognisable part of a host', () => {
    expect(siteName('github.com')).toBe('github');
    expect(siteName('docs.acme.io')).toBe('acme');
    expect(siteName('bbc.co.uk')).toBe('bbc');
    expect(siteName('news.bbc.co.uk')).toBe('bbc');
    expect(siteName('localhost')).toBe('localhost');
    expect(siteName('127.0.0.1')).toBe('127.0.0.1');
  });
});

describe('duplicates', () => {
  it('keeps the first copy of each page', () => {
    const a = tab('https://a.com/', { index: 0 });
    const b = tab('https://a.com/', { index: 1 });
    const c = tab('https://a.com/?x=1', { index: 2 });
    const d = tab('https://a.com/', { index: 3 });
    expect(duplicateTabIds([d, c, b, a])).toEqual([b.id, d.id]);
  });

  it('never closes the active or a pinned copy', () => {
    const first = tab('https://a.com/', { index: 0 });
    const active = tab('https://a.com/', { index: 1 });
    const pinned = tab('https://a.com/', { index: 2, pinned: true });
    expect(duplicateTabIds([first, active, pinned], new Set([active.id!]))).toEqual([first.id]);
  });

  it('ignores browser pages', () => {
    expect(duplicateTabIds([tab('chrome://newtab'), tab('chrome://newtab')])).toEqual([]);
  });
});

describe('stored settings', () => {
  it('fills in defaults and repairs invalid values', () => {
    expect(normalizeSettings(undefined)).toEqual({ theme: 'system', focusMinutes: 25, notifications: true, pauseWhenIdle: true, restoreTarget: 'new-window', skipOpenTabs: true });
    expect(normalizeSettings({ theme: 'neon', focusMinutes: 9999, notifications: 'no', restoreTarget: 'current-window', skipOpenTabs: false })).toEqual({
      theme: 'system', focusMinutes: 480, notifications: true, pauseWhenIdle: true, restoreTarget: 'current-window', skipOpenTabs: false,
    });
  });

  it('clamps session lengths', () => {
    expect(clampMinutes('45')).toBe(45);
    expect(clampMinutes(0)).toBe(1);
    expect(clampMinutes(-3)).toBe(1);
    expect(clampMinutes('abc', 30)).toBe(30);
    expect(clampMinutes(12.6)).toBe(13);
  });

  it('reads a store from empty or damaged storage without throwing', () => {
    const store = storeFromRaw({ 'sf.workspaces': 'oops', 'sf.history': null });
    expect(store).toMatchObject({ workspaces: [], trash: [], session: null, history: [] });
  });
});
