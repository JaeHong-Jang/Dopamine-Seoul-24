// Dijkstra가 쓰는 이진 min-heap. 노드마다 (키, 가중치) 쌍을 보관한다.
// Array<[number, string]> 로 유지하고 비교는 키의 크기로만 한다.
export class MinHeap {
  private data: [number, string][] = [];

  get size(): number {
    return this.data.length;
  }

  push(priority: number, value: string): void {
    this.data.push([priority, value]);
    this.bubbleUp(this.data.length - 1);
  }

  pop(): [number, string] | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length) {
      this.data[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(i: number): void {
    const item = this.data[i];
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.data[parent][0] <= item[0]) break;
      this.data[i] = this.data[parent];
      i = parent;
    }
    this.data[i] = item;
  }

  private sinkDown(i: number): void {
    const n = this.data.length;
    const item = this.data[i];
    while (true) {
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      let s = i;
      if (l < n && this.data[l][0] < this.data[s][0]) s = l;
      if (r < n && this.data[r][0] < this.data[s][0]) s = r;
      if (s === i) break;
      this.data[i] = this.data[s];
      i = s;
    }
    this.data[i] = item;
  }
}
