// Lücken in WebViews ab Chrome 57. Syntax senkt Vite beim Bauen ab, fehlende Funktionen nicht.
/* eslint-disable @typescript-eslint/no-explicit-any */
const add = (o: any, name: string, value: unknown) => {
  if (!(name in o)) Object.defineProperty(o, name, { value, writable: true, configurable: true });
};
add(window, 'globalThis', window);
add(window, 'queueMicrotask', (f: () => void) => void Promise.resolve().then(f));
add(Object, 'fromEntries', (it: Iterable<[string, unknown]>) => {
  const o: Record<string, unknown> = {};
  for (const [k, v] of it) o[k] = v;
  return o;
});
add(Array.prototype, 'flat', function (this: unknown[]) {
  return ([] as unknown[]).concat(...(this as any));
});
add(Array.prototype, 'flatMap', function (this: any[], fn: any) {
  return ([] as unknown[]).concat(...this.map(fn));
});
add(Element.prototype, 'replaceChildren', function (this: Element, ...n: Node[]) {
  this.textContent = '';
  this.append(...n);
});
add(Blob.prototype, 'text', function (this: Blob) {
  return new Response(this).text();
});
export {};
