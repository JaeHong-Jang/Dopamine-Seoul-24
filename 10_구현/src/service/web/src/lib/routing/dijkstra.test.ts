// Dijkstra 단위 테스트: 손 계산 가능한 작은 그래프로 확인
import { describe, expect, it } from 'vitest';
import { shortestWalk } from './dijkstra';
import type { WalkGraph } from './types';

// 간단한 정사각 그래프
//   a --5-- b
//   |       |
//   2       1
//   |       |
//   c --2-- d
const square: WalkGraph = {
  nodes: { a: [0, 0], b: [0.00005, 0], c: [0, -0.00002], d: [0.00005, -0.00002] },
  edges: [
    ['a', 'b', 5, [[0, 0], [0.00005, 0]]],
    ['a', 'c', 2, [[0, 0], [0, -0.00002]]],
    ['b', 'd', 1, [[0.00005, 0], [0.00005, -0.00002]]],
    ['c', 'd', 2, [[0, -0.00002], [0.00005, -0.00002]]],
  ],
};

describe('shortestWalk', () => {
  it('a→d 최단 경로는 5가 아니라 a-c-d (길이 4)', () => {
    const r = shortestWalk(square, 'a', 'd');
    expect(r?.lengthM).toBe(4);
    // 좌표열이 a → c → d 순서를 담는다 (중복 꼭짓점 없이)
    expect(r?.coords).toEqual([
      [0, 0],
      [0, -0.00002],
      [0.00005, -0.00002],
    ]);
  });

  it('반대 방향(d→a)도 같은 길이', () => {
    expect(shortestWalk(square, 'd', 'a')?.lengthM).toBe(4);
  });

  it('없는 노드는 null', () => {
    expect(shortestWalk(square, 'a', 'zzz')).toBeNull();
  });

  it('같은 노드끼리는 길이 0', () => {
    expect(shortestWalk(square, 'a', 'a')?.lengthM).toBe(0);
  });

  it('간선이 끊긴 그래프에서는 null', () => {
    const g: WalkGraph = { nodes: { a: [0, 0], b: [1, 1] }, edges: [] };
    expect(shortestWalk(g, 'a', 'b')).toBeNull();
  });
});
